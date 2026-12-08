from collections import defaultdict

from openpyxl.formula.translate import Translator, TranslatorError
from openpyxl.utils.cell import coordinate_from_string

from formula_engine.models import FormulaRecord
from openpyxl import load_workbook
from openpyxl.formula.translate import Translator, TranslatorError
from openpyxl.utils import get_column_letter

def analyze_formula_patterns(workbook):
    
    """
    Analyse formula structures within worksheet columns.

    Formulas with matching relative-reference structures
    are grouped together. Multiple patterns in a column
    are flagged for further investigation.
    """

    formula_records = FormulaRecord.objects.filter(
        workbook=workbook
    ).select_related('worksheet')

    grouped_patterns = defaultdict(
        lambda: defaultdict(list)
    )

    formula_count = 0

    for record in formula_records:

        column, _ = coordinate_from_string(
            record.cell_address
        )

        try:
            normalized_pattern = Translator(
                record.formula_text,
                origin=record.cell_address
            ).translate_formula(
                f"{column}1"
            )

        except TranslatorError:
            normalized_pattern = record.formula_text

        grouped_patterns[
            (record.worksheet.name, column)
        ][normalized_pattern].append(
            record.cell_address
        )

        formula_count += 1

    results = []

    for (worksheet_name, column), patterns in grouped_patterns.items():

        pattern_details = [
            {
                "pattern": pattern,
                "cells": sorted(cells),
                "count": len(cells),
            }
            for pattern, cells in patterns.items()
        ]

        results.append({
            "worksheet": worksheet_name,
            "column": column,
            "pattern_count": len(pattern_details),
            "has_multiple_patterns": len(pattern_details) > 1,
            "patterns": pattern_details,
        })

    return {
        "formula_count": formula_count,
        "pattern_group_count": len(results),
        "groups_with_multiple_patterns": sum(
            1 for group in results
            if group["has_multiple_patterns"]
        ),
        "pattern_groups": results,
    }

def detect_hardcoded_values(workbook):
    """
    Identify manually entered numeric values inside
    columns that contain formulas.

    These values are flagged for review, not automatically
    classified as errors.
    """

    excel_file = load_workbook(
        workbook.file.path,
        read_only=True,
        data_only=False,
        keep_links=False
    )

    findings = []

    try:
        for worksheet in excel_file.worksheets:

            formula_columns = set()

            for row in worksheet.iter_rows():

                for cell in row:

                    if cell.data_type == 'f':
                        formula_columns.add(cell.column)

            if not formula_columns:
                continue

            for row in worksheet.iter_rows():

                for cell in row:

                    # Skip empty cells safely.
                    if not hasattr(cell, 'column'):
                        continue

                    if cell.column not in formula_columns:
                        continue

                    if cell.data_type == 'f':
                        continue

                    if cell.value is None:
                        continue

                    if isinstance(cell.value, (int, float)):
                        findings.append({
                            "worksheet": worksheet.title,
                            "cell": cell.coordinate,
                            "value": cell.value,
                            "reason": (
                                "Hardcoded value in a "
                                "formula-containing column."
                            ),
                            "severity": "review"
                        })

    finally:
        excel_file.close()

    return {
        "hardcoded_value_count": len(findings),
        "findings": findings
    }


def detect_missing_formulas(workbook):
    """
    Detect blank cells between formula sequences.
    Two consecutive matching formulas establish the expected pattern.
    """

    excel_file = load_workbook(
        workbook.file.path,
        read_only=True,
        data_only=False,
        keep_links=False
    )

    findings = []

    try:
        for worksheet in excel_file.worksheets:

            formulas_by_column = {}
            non_empty_cells = set()

            for row_index, row in enumerate(
                worksheet.iter_rows(), start=1
            ):
                for column_index, cell in enumerate(row, start=1):

                    if cell.value is None:
                        continue

                    address = (
                        f"{get_column_letter(column_index)}"
                        f"{row_index}"
                    )

                    non_empty_cells.add(address)

                    if cell.data_type == 'f':
                        column = get_column_letter(column_index)

                        formulas_by_column.setdefault(
                            column, []
                        ).append(
                            (row_index, cell.value, address)
                        )

            for column, formulas in formulas_by_column.items():

                formulas.sort(key=lambda item: item[0])

                # Three formulas are needed:
                # two matching formulas followed by a formula
                # after a single blank row.
                for index in range(len(formulas) - 2):

                    first_row, first_formula, first_address = (
                        formulas[index]
                    )

                    second_row, second_formula, second_address = (
                        formulas[index + 1]
                    )

                    third_row, third_formula, third_address = (
                        formulas[index + 2]
                    )

                    # The first two formulas must be consecutive.
                    if second_row - first_row != 1:
                        continue

                    # The third formula must be two rows after the second.
                    if third_row - second_row != 2:
                        continue

                    missing_row = second_row + 1
                    missing_address = f"{column}{missing_row}"

                    if missing_address in non_empty_cells:
                        continue

                    try:
                        anchor = f"{column}500000"

                        first_pattern = Translator(
                            first_formula,
                            origin=first_address
                        ).translate_formula(anchor)

                        second_pattern = Translator(
                            second_formula,
                            origin=second_address
                        ).translate_formula(anchor)

                    except TranslatorError:
                        continue

                    if first_pattern != second_pattern:
                        continue

                    findings.append({
                        "worksheet": worksheet.title,
                        "cell": missing_address,
                        "reason": (
                            "Blank cell between two consecutive "
                            "formulas with matching patterns and "
                            "a subsequent formula."
                        ),
                        "severity": "review"
                    })

    finally:
        excel_file.close()

    return {
        "missing_formula_count": len(findings),
        "findings": findings
    }


def detect_inconsistent_formulas(workbook):
    """
    Identify formulas whose relative-reference pattern
    differs from the dominant pattern in their column.

    Findings are flagged for human review, not automatically
    classified as formula errors.
    """

    pattern_analysis = analyze_formula_patterns(workbook)

    formula_records = FormulaRecord.objects.filter(
        workbook=workbook
    ).select_related('worksheet')

    # Map each formula cell to its original formula.
    formula_lookup = {
        (record.worksheet.name, record.cell_address): record.formula_text
        for record in formula_records
    }

    findings = []

    for group in pattern_analysis["pattern_groups"]:

        patterns = group["patterns"]

        # No inconsistency if there is only one pattern.
        if len(patterns) < 2:
            continue

        # Identify the most common pattern.
        highest_count = max(
            pattern["count"] for pattern in patterns
        )

        dominant_patterns = [
            pattern for pattern in patterns
            if pattern["count"] == highest_count
        ]

        # Avoid guessing when multiple patterns are equally common.
        if len(dominant_patterns) != 1:
            continue

        expected_pattern = dominant_patterns[0]["pattern"]

        # Flag cells belonging to less common patterns.
        for pattern in patterns:

            if pattern["pattern"] == expected_pattern:
                continue

            for cell_address in pattern["cells"]:

                detected_formula = formula_lookup.get(
                    (group["worksheet"], cell_address)
                )

                findings.append({
                    "worksheet": group["worksheet"],
                    "cell": cell_address,
                    "formula": detected_formula,
                    "detected_pattern": pattern["pattern"],
                    "expected_pattern": expected_pattern,
                    "reason": (
                        "Formula pattern differs from the "
                        "dominant pattern in its column."
                    ),
                    "severity": "review"
                })

    return {
        "inconsistent_formula_count": len(findings),
        "findings": findings
    }


def detect_broken_formula_references(workbook):
    """
    Detect formulas containing broken Excel references (#REF!).
    """

    excel_file = load_workbook(
        workbook.file.path,
        read_only=True,
        data_only=False,
        keep_links=False
    )

    findings = []

    try:
        for worksheet in excel_file.worksheets:

            for row in worksheet.iter_rows():

                for cell in row:

                    if cell.data_type != 'f':
                        continue

                    formula = str(cell.value)

                    if '#REF!' in formula.upper():

                        findings.append({
                            "worksheet": worksheet.title,
                            "cell": cell.coordinate,
                            "formula": formula,
                            "reason": (
                                "Formula contains a broken "
                                "cell reference (#REF!)."
                            ),
                            "severity": "high"
                        })

    finally:
        excel_file.close()

    return {
        "broken_reference_count": len(findings),
        "findings": findings
    }
