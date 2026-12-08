import math
from collections import Counter
from datetime import date, datetime, time
from statistics import mean, median, pstdev

from openpyxl import load_workbook
from openpyxl.utils import get_column_letter


MAX_FINDINGS = 300
MIN_COLUMN_VALUES = 4
MIN_OUTLIER_VALUES = 5
DOMINANT_TYPE_THRESHOLD = 0.75

FINDING_TYPES = (
    'duplicate_records',
    'duplicate_column_values',
    'missing_values',
    'missing_records',
    'high_missing_columns',
    'invalid_dates',
    'inconsistent_types',
    'numeric_outliers',
)

OUTLIER_METHODS = {
    'iqr': 'IQR',
    'zscore': 'Z-score',
    'modified_zscore': 'Modified Z-score',
}


class InvalidDuplicateColumnSelection(Exception):
    pass


def _is_blank(value):
    return value is None or (isinstance(value, str) and not value.strip())


def _value_type(value, cell_data_type):
    if cell_data_type == 'e':
        return 'error'
    if isinstance(value, bool):
        return 'boolean'
    if isinstance(value, (datetime, date, time)):
        return 'date'
    if isinstance(value, (int, float)):
        return 'number'
    if isinstance(value, str):
        return 'text'
    return 'other'


def _normalize_value(value):
    if isinstance(value, (datetime, date, time)):
        return value.isoformat()
    if isinstance(value, str):
        return value.strip()
    try:
        hash(value)
    except TypeError:
        return repr(value)
    return value


def _display_value(value):
    if isinstance(value, (datetime, date, time)):
        return value.isoformat()
    if value is None:
        return ''
    return str(value)[:160]


def _parse_iso_date(value):
    try:
        datetime.fromisoformat(value.strip().replace('Z', '+00:00'))
        return True
    except ValueError:
        try:
            date.fromisoformat(value.strip())
            return True
        except ValueError:
            return False


def _parse_numeric_text(value):
    try:
        return math.isfinite(float(value.strip()))
    except (TypeError, ValueError):
        return False


def _percentile(sorted_values, fraction):
    position = (len(sorted_values) - 1) * fraction
    lower_index = math.floor(position)
    upper_index = math.ceil(position)
    if lower_index == upper_index:
        return float(sorted_values[lower_index])

    weight = position - lower_index
    return (
        float(sorted_values[lower_index]) * (1 - weight)
        + float(sorted_values[upper_index]) * weight
    )


def _empty_counts():
    return {finding_type: 0 for finding_type in FINDING_TYPES}


def _record_finding(findings, summary, worksheet_summary, finding):
    finding_type = finding['type']
    summary[finding_type] += 1
    worksheet_summary['counts'][finding_type] += 1
    summary['total_findings'] += 1
    if len(findings) < MAX_FINDINGS:
        findings.append(finding)


def _analyze_worksheet(
    worksheet,
    worksheet_index,
    selected_duplicate_columns,
    outlier_method,
    missing_threshold,
    findings,
    summary,
):
    worksheet_summary = {
        'index': worksheet_index,
        'name': worksheet.title,
        'header_row': None,
        'rows_analyzed': 0,
        'counts': _empty_counts(),
        'columns': [],
    }
    max_column = worksheet.max_column or 0
    if not max_column:
        return worksheet_summary

    headers = []
    column_values = [[] for _ in range(max_column)]
    column_stats = [
        {'populated': 0, 'missing': 0}
        for _ in range(max_column)
    ]
    seen_rows = {}
    selected_column_indexes = {
        column_index - 1
        for selected_worksheet_index, column_index in selected_duplicate_columns
        if selected_worksheet_index == worksheet_index
    }
    seen_column_values = {
        column_index: {}
        for column_index in selected_column_indexes
    }
    duplicate_column_counts = Counter()
    pending_blank_rows = []
    last_data_row = None

    for row_number, row in enumerate(
        worksheet.iter_rows(min_row=1, max_col=max_column),
        start=1,
    ):
        values = [cell.value for cell in row]
        row_has_values = any(not _is_blank(value) for value in values)

        if worksheet_summary['header_row'] is None:
            if row_has_values:
                worksheet_summary['header_row'] = row_number
                headers = values
            continue

        if not row_has_values:
            if last_data_row is not None:
                pending_blank_rows.append(row_number)
            continue

        for blank_row in pending_blank_rows:
            last_column = get_column_letter(max_column)
            _record_finding(
                findings,
                summary,
                worksheet_summary,
                {
                    'type': 'missing_records',
                    'worksheet': worksheet.title,
                    'cell': f'A{blank_row}',
                    'range': f'A{blank_row}:{last_column}{blank_row}',
                    'title': 'Entirely blank record',
                    'value': '',
                    'reason': (
                        'This completely blank row sits between populated '
                        'records. It may be a separator; confirm whether a '
                        'record is missing.'
                    ),
                    'severity': 'review',
                },
            )
        pending_blank_rows = []
        worksheet_summary['rows_analyzed'] += 1
        last_data_row = row_number

        for column_index, cell in enumerate(row):
            cell_address = (
                f'{get_column_letter(column_index + 1)}{row_number}'
            )
            if _is_blank(cell.value):
                column_stats[column_index]['missing'] += 1
                _record_finding(
                    findings,
                    summary,
                    worksheet_summary,
                    {
                        'type': 'missing_values',
                        'worksheet': worksheet.title,
                        'cell': cell_address,
                        'column': _column_name(headers, column_index),
                        'title': 'Missing value',
                        'value': '',
                        'reason': (
                            'This cell is blank in a row containing other data. '
                            'A blank may be intentional; review the row context.'
                        ),
                        'severity': 'review',
                    },
                )
                continue

            column_stats[column_index]['populated'] += 1
            if cell.data_type != 'f':
                column_values[column_index].append(
                    (cell.value, cell.data_type, cell_address)
                )
                if column_index in selected_column_indexes:
                    normalized_value = _normalize_value(cell.value)
                    seen_values = seen_column_values[column_index]
                    if normalized_value in seen_values:
                        duplicate_column_counts[column_index] += 1
                        column_name = _column_name(headers, column_index)
                        _record_finding(
                            findings,
                            summary,
                            worksheet_summary,
                            {
                                'type': 'duplicate_column_values',
                                'worksheet': worksheet.title,
                                'cell': cell_address,
                                'column': column_name,
                                'column_letter': get_column_letter(
                                    column_index + 1
                                ),
                                'title': 'Repeated column value',
                                'value': _display_value(cell.value),
                                'reason': (
                                    f'This value was first seen in '
                                    f'{seen_values[normalized_value]} in '
                                    f'"{column_name}". Repeated identifiers '
                                    'may be expected; verify uniqueness rules.'
                                ),
                                'severity': 'review',
                            },
                        )
                    else:
                        seen_values[normalized_value] = cell_address

        row_key = tuple(_normalize_value(value) for value in values)
        if row_key in seen_rows:
            last_column = get_column_letter(max_column)
            _record_finding(
                findings,
                summary,
                worksheet_summary,
                {
                    'type': 'duplicate_records',
                    'worksheet': worksheet.title,
                    'cell': f'A{row_number}',
                    'range': f'A{row_number}:{last_column}{row_number}',
                    'title': 'Possible duplicate record',
                    'value': f'Matches row {seen_rows[row_key]}',
                    'reason': (
                        'Every value in this row matches an earlier data row. '
                        'Confirm whether this repeated record is expected.'
                    ),
                    'severity': 'review',
                },
            )
        else:
            seen_rows[row_key] = row_number

    for column_index, observations in enumerate(column_values):
        _analyze_column(
            worksheet,
            headers,
            column_index,
            observations,
            outlier_method,
            findings,
            summary,
            worksheet_summary,
        )

    for column_index, column_stat in enumerate(column_stats):
        missing_count = column_stat['missing']
        missing_percentage = (
            100 * missing_count / worksheet_summary['rows_analyzed']
            if worksheet_summary['rows_analyzed']
            else 0
        )
        column_name = _column_name(headers, column_index)
        column_letter = get_column_letter(column_index + 1)

        if (
            worksheet_summary['rows_analyzed']
            and missing_percentage >= missing_threshold
        ):
            _record_finding(
                findings,
                summary,
                worksheet_summary,
                {
                    'type': 'high_missing_columns',
                    'worksheet': worksheet.title,
                    'cell': column_letter,
                    'column': column_name,
                    'column_letter': column_letter,
                    'title': 'High proportion of missing values',
                    'value': (
                        f'{missing_count} of '
                        f'{worksheet_summary["rows_analyzed"]} data rows '
                        f'({missing_percentage:.1f}%)'
                    ),
                    'reason': (
                        f'{missing_count} of {worksheet_summary["rows_analyzed"]} '
                        f'data rows are blank in "{column_name}" '
                        f'({missing_percentage:.1f}%), meeting the selected '
                        f'{missing_threshold:g}% review threshold.'
                    ),
                    'severity': 'review',
                },
            )

        worksheet_summary['columns'].append({
            'index': column_index + 1,
            'letter': column_letter,
            'name': column_name,
            'populated_count': column_stat['populated'],
            'missing_count': missing_count,
            'missing_percentage': round(missing_percentage, 1),
            'duplicate_count': duplicate_column_counts[column_index],
            'duplicate_check_selected': (
                column_index in selected_column_indexes
            ),
            'token': f'{worksheet_index}:{column_index + 1}',
        })

    return worksheet_summary


def _column_name(headers, column_index):
    header = headers[column_index] if column_index < len(headers) else None
    return str(header).strip() if not _is_blank(header) else (
        f'Column {get_column_letter(column_index + 1)}'
    )


def _analyze_column(
    worksheet,
    headers,
    column_index,
    observations,
    outlier_method,
    findings,
    summary,
    worksheet_summary,
):
    typed_values = [
        (value, cell_type, coordinate, _value_type(value, cell_type))
        for value, cell_type, coordinate in observations
    ]
    type_counts = Counter(item[3] for item in typed_values)
    column_name = _column_name(headers, column_index)

    if len(typed_values) >= MIN_COLUMN_VALUES:
        most_common = type_counts.most_common()
        dominant_type, dominant_count = most_common[0]
        has_unique_dominant = len(most_common) == 1 or (
            dominant_count > most_common[1][1]
        )
        if (
            has_unique_dominant
            and dominant_count / len(typed_values) >= DOMINANT_TYPE_THRESHOLD
        ):
            for value, _, coordinate, value_type in typed_values:
                if value_type == dominant_type:
                    continue

                is_invalid_date = (
                    dominant_type == 'date'
                    and value_type == 'text'
                    and not _parse_iso_date(value)
                )
                is_numeric_text = (
                    dominant_type == 'number'
                    and value_type == 'text'
                    and _parse_numeric_text(value)
                )
                finding_type = (
                    'invalid_dates'
                    if is_invalid_date
                    else 'inconsistent_types'
                )

                if is_invalid_date:
                    title = 'Possible invalid date'
                    reason = (
                        f'Most populated cells in "{column_name}" are dates, '
                        'but this value is text that does not match an ISO date. '
                        'Confirm the intended date format.'
                    )
                else:
                    title = 'Inconsistent data type'
                    detail = (
                        'This value is a number stored as text.'
                        if is_numeric_text
                        else f'This value is {value_type}, while most populated '
                        f'cells in "{column_name}" are {dominant_type}.'
                    )
                    reason = (
                        f'{detail} This may be intentional; review the column '
                        'before changing the value.'
                    )

                _record_finding(
                    findings,
                    summary,
                    worksheet_summary,
                    {
                        'type': finding_type,
                        'worksheet': worksheet.title,
                        'cell': coordinate,
                        'column': column_name,
                        'title': title,
                        'value': _display_value(value),
                        'reason': reason,
                        'severity': 'review',
                    },
                )

    numeric_values = [
        (float(value), coordinate)
        for value, _, coordinate, value_type in typed_values
        if value_type == 'number' and math.isfinite(float(value))
    ]
    if len(numeric_values) < MIN_OUTLIER_VALUES:
        return

    values = [value for value, _ in numeric_values]
    outlier_results = []
    if outlier_method == 'iqr':
        sorted_values = sorted(values)
        first_quartile = _percentile(sorted_values, 0.25)
        third_quartile = _percentile(sorted_values, 0.75)
        interquartile_range = third_quartile - first_quartile
        lower_fence = first_quartile - 1.5 * interquartile_range
        upper_fence = third_quartile + 1.5 * interquartile_range
        outlier_results = [
            (
                value,
                coordinate,
                (
                    f'Value is outside the 1.5xIQR range '
                    f'({lower_fence:g} to {upper_fence:g}).'
                ),
            )
            for value, coordinate in numeric_values
            if value < lower_fence or value > upper_fence
        ]
    elif outlier_method == 'zscore':
        standard_deviation = pstdev(values)
        if standard_deviation:
            average = mean(values)
            outlier_results = [
                (
                    value,
                    coordinate,
                    (
                        f'Absolute Z-score {abs((value - average) / standard_deviation):.2f} '
                        'exceeds the 3.0 threshold.'
                    ),
                )
                for value, coordinate in numeric_values
                if abs((value - average) / standard_deviation) > 3.0
            ]
    else:
        median_value = median(values)
        median_absolute_deviation = median(
            abs(value - median_value) for value in values
        )
        if median_absolute_deviation:
            outlier_results = [
                (
                    value,
                    coordinate,
                    (
                        f'Absolute modified Z-score '
                        f'{abs(0.6745 * (value - median_value) / median_absolute_deviation):.2f} '
                        'exceeds the 3.5 threshold.'
                    ),
                )
                for value, coordinate in numeric_values
                if (
                    abs(
                        0.6745
                        * (value - median_value)
                        / median_absolute_deviation
                    )
                    > 3.5
                )
            ]
        else:
            outlier_results = [
                (
                    value,
                    coordinate,
                    (
                        'The median absolute deviation is zero; this value '
                        'differs from the column median.'
                    ),
                )
                for value, coordinate in numeric_values
                if value != median_value
            ]

    for numeric_value, coordinate, reason in outlier_results:

        _record_finding(
            findings,
            summary,
            worksheet_summary,
            {
                'type': 'numeric_outliers',
                'worksheet': worksheet.title,
                'cell': coordinate,
                'column': column_name,
                'title': 'Unusual numerical value',
                'value': _display_value(numeric_value),
                'reason': (
                    f'{reason} The {OUTLIER_METHODS[outlier_method]} method '
                    'flags it for review, not as an automatic error.'
                ),
                'severity': 'review',
            },
        )


def analyze_workbook_data_quality(
    workbook_record,
    selected_duplicate_columns=None,
    outlier_method='iqr',
    missing_threshold=50,
):
    selected_duplicate_columns = selected_duplicate_columns or set()
    excel_workbook = load_workbook(
        workbook_record.file.path,
        read_only=True,
        data_only=False,
        keep_links=False,
    )
    findings = []
    summary = _empty_counts()
    summary['total_findings'] = 0

    try:
        worksheets = excel_workbook.worksheets
        for worksheet_index, column_index in selected_duplicate_columns:
            if (
                worksheet_index < 0
                or worksheet_index >= len(worksheets)
                or column_index < 1
                or column_index > (worksheets[worksheet_index].max_column or 0)
            ):
                raise InvalidDuplicateColumnSelection(
                    'A selected duplicate-check column is not in this workbook.'
                )

        worksheet_summaries = [
            _analyze_worksheet(
                worksheet,
                worksheet_index,
                selected_duplicate_columns,
                outlier_method,
                missing_threshold,
                findings,
                summary,
            )
            for worksheet_index, worksheet in enumerate(worksheets)
        ]
    finally:
        excel_workbook.close()

    outlier_method_details = {
        'iqr': 'IQR uses 1.5xIQR fences and is the default robust method.',
        'zscore': 'Z-score flags values more than 3 standard deviations from the mean.',
        'modified_zscore': (
            'Modified Z-score uses the median and median absolute deviation '
            'with a 3.5 threshold.'
        ),
    }

    return {
        'workbook_id': str(workbook_record.id),
        'workbook_name': workbook_record.name,
        'summary': summary,
        'worksheets': worksheet_summaries,
        'findings': findings,
        'findings_truncated': summary['total_findings'] > len(findings),
        'finding_limit': MAX_FINDINGS,
        'outlier_method': outlier_method,
        'outlier_method_label': OUTLIER_METHODS[outlier_method],
        'missing_threshold_percent': missing_threshold,
        'selected_duplicate_columns': sorted(
            f'{worksheet_index}:{column_index}'
            for worksheet_index, column_index in selected_duplicate_columns
        ),
        'methodology': (
            'The first non-empty row in each worksheet is treated as headings. '
            'Possible issues are heuristic review prompts, not confirmed errors. '
            'Entirely blank rows are reported only when between populated records. '
            f'Columns at or above {missing_threshold:g}% blank cells are flagged. '
            'Date and type differences require at least four values and a 75% '
            'dominant type. Numeric outliers require at least five values. '
            f'{outlier_method_details[outlier_method]}'
        ),
    }
