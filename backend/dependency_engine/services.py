
import re

import networkx as nx

from openpyxl.utils.cell import range_boundaries, get_column_letter

from formula_engine.models import FormulaRecord
from .models import CellDependency

CELL = r"\$?[A-Z]{1,3}\$?\d+"

REFERENCE_PATTERN = re.compile(
    rf"(?<![A-Za-z0-9_.])"
    rf"(?:"
    rf"'(?P<sheet_quoted>(?:[^']|'')+)'"
    rf"|(?P<sheet_unquoted>[A-Za-z_][A-Za-z0-9_. ]*)"
    rf")?!?"
    rf"(?P<start>{CELL})"
    rf"(?:\s*:\s*"
    rf"(?:"
    rf"'(?P<end_sheet_quoted>(?:[^']|'')+)'"
    rf"|(?P<end_sheet_unquoted>[A-Za-z_][A-Za-z0-9_. ]*)"
    rf")?!?"
    rf"(?P<end>{CELL}))?",
    re.IGNORECASE
)

STRING_PATTERN = re.compile(r'"(?:[^"]|"")*"')

MAX_RANGE_CELLS = 10000


def extract_dependencies(workbook):
    """
    Extract direct cell dependencies from stored formulas.
    Supports basic cell references and ranges.
    """

    worksheets = {
        sheet.name.casefold(): sheet
        for sheet in workbook.worksheets.all()
    }

    formula_records = FormulaRecord.objects.filter(
        workbook=workbook
    ).select_related('worksheet')

    dependencies = []

    for record in formula_records:

        formula = STRING_PATTERN.sub(
            '""',
            record.formula_text
        )

        for match in REFERENCE_PATTERN.finditer(formula):

            quoted_sheet = match.group('sheet_quoted')
            unquoted_sheet = match.group('sheet_unquoted')

            end_quoted_sheet = match.group('end_sheet_quoted')
            end_unquoted_sheet = match.group('end_sheet_unquoted')

            start_cell = match.group('start')
            end_cell = match.group('end')

            referenced_sheet = (
                quoted_sheet.replace("''", "'")
                if quoted_sheet
                else unquoted_sheet
            )

            end_referenced_sheet = (
                end_quoted_sheet.replace("''", "'")
                if end_quoted_sheet
                else end_unquoted_sheet
            )

            start_sheet = (
                worksheets.get(referenced_sheet.strip().casefold())
                if referenced_sheet
                else record.worksheet
            )

            target_sheet = (
                worksheets.get(end_referenced_sheet.strip().casefold())
                if end_referenced_sheet
                else start_sheet
            )

            if start_sheet is None or target_sheet is None:
                continue

            if start_sheet != target_sheet:
                continue

            if end_cell:

                min_col, min_row, max_col, max_row = range_boundaries(
                    f"{start_cell}:{end_cell}"
                )

                total_cells = (
                    (max_col - min_col + 1) *
                    (max_row - min_row + 1)
                )

                if total_cells > MAX_RANGE_CELLS:
                    continue

                referenced_cells = [
                    f"{get_column_letter(col)}{row}"
                    for row in range(min_row, max_row + 1)
                    for col in range(min_col, max_col + 1)
                ]

            else:
                referenced_cells = [
                    start_cell.replace('$', '')
                ]

            for cell_address in referenced_cells:

                dependencies.append(
                    CellDependency(
                        workbook=workbook,
                        worksheet=record.worksheet,
                        source_cell=record.cell_address,
                        target_worksheet=target_sheet,
                        target_cell=cell_address
                    )
                )

    CellDependency.objects.filter(
        workbook=workbook
    ).delete()

    CellDependency.objects.bulk_create(
        dependencies,
        ignore_conflicts=True
    )

    return len(dependencies)

def build_dependency_graph(workbook):
    """
    Build a directed graph from stored cell dependencies.
    """

    graph = nx.DiGraph()

    dependencies = CellDependency.objects.filter(
        workbook=workbook
    ).select_related(
        'worksheet',
        'target_worksheet'
    )

    for dependency in dependencies:

        source = (
            f"{dependency.worksheet.name}!"
            f"{dependency.source_cell}"
        )

        target = (
            f"{dependency.target_worksheet.name}!"
            f"{dependency.target_cell}"
        )

        # The formula cell depends on the referenced cell.
        graph.add_edge(target, source)

    return graph


def detect_circular_dependencies(workbook):
    """
    Detect circular dependencies in a workbook.

    Returns the circular dependency paths found in the graph.
    """
    graph = build_dependency_graph(workbook)

    strongly_connected_components = list(
        nx.strongly_connected_components(graph)
    )

    circular_dependencies = []

    for component in strongly_connected_components:

        # A component with multiple nodes contains a cycle.
        if len(component) > 1:
            circular_dependencies.append(
                sorted(component)
            )

        # A node connected to itself is also a cycle.
        elif len(component) == 1:
            node = next(iter(component))

            if graph.has_edge(node, node):
                circular_dependencies.append([node])

    return {
        "has_circular_dependencies": bool(circular_dependencies),
        "circular_dependency_count": len(circular_dependencies),
        "circular_dependencies": circular_dependencies,
    }


def trace_downstream_dependencies(workbook, cell):
    """
    Find all cells that depend directly or indirectly
    on the selected cell.
    """

    graph = build_dependency_graph(workbook)

    if cell not in graph:
        return {
            "cell": cell,
            "affected_cells": [],
            "affected_count": 0,
        }

    affected_cells = nx.descendants(graph, cell)

    return {
        "cell": cell,
        "affected_cells": sorted(affected_cells),
        "affected_count": len(affected_cells),
    }

def analyze_dependency_impact(workbook, cell):
    """
    Analyse direct and indirect impacts of a selected cell.
    """

    graph = build_dependency_graph(workbook)

    if cell not in graph:
        return {
            "cell": cell,
            "cell_found": False,
            "direct_impacts": [],
            "indirect_impacts": [],
            "total_affected_cells": [],
            "direct_count": 0,
            "indirect_count": 0,
            "total_affected_count": 0,
        }

    direct_impacts = set(graph.successors(cell))

    all_affected = nx.descendants(graph, cell)

    indirect_impacts = all_affected - direct_impacts - {cell}

    total_affected = direct_impacts | indirect_impacts

    return {
        "cell": cell,
        "cell_found": True,
        "direct_impacts": sorted(direct_impacts),
        "indirect_impacts": sorted(indirect_impacts),
        "total_affected_cells": sorted(total_affected),
        "direct_count": len(direct_impacts),
        "indirect_count": len(indirect_impacts),
        "total_affected_count": len(total_affected),
    }
    
