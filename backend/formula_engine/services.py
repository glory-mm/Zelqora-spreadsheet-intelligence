from openpyxl import load_workbook
from .models import FormulaRecord


def extract_workbook_formulas(workbook_record):
    """
    Extract formulas from every worksheet in an uploaded workbook.
    Stores formula locations and original formula text.
    Does not calculate formulas.
    """

    excel_file = load_workbook(
        workbook_record.file.path,
        read_only=True,
        data_only=False,
        keep_links=False
    )

    extracted_count = 0

    try:
        for worksheet in excel_file.worksheets:

            worksheet_record = workbook_record.worksheets.get(
                name=worksheet.title
            )

            formulas = []

            for row in worksheet.iter_rows():
                for cell in row:

                    if cell.data_type == 'f':
                        formulas.append(
                            FormulaRecord(
                                workbook=workbook_record,
                                worksheet=worksheet_record,
                                cell_address=cell.coordinate,
                                formula_text=cell.value
                            )
                        )

            if formulas:
                FormulaRecord.objects.bulk_create(
                    formulas,
                    ignore_conflicts=True
                )

                extracted_count += len(formulas)

    finally:
        excel_file.close()

    return extracted_count