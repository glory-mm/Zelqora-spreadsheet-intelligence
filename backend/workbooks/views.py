
import logging
import os
import zipfile

from openpyxl import load_workbook
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import generics
from rest_framework.parsers import MultiPartParser, FormParser
from django.db import transaction

from .models import Workbook, Worksheet
from .serializers import (
    WorkbookUploadSerializer,
    WorkbookListSerializer,
)

logger = logging.getLogger(__name__)

MAX_FILE_SIZE = 10 * 1024 * 1024
MAX_UNCOMPRESSED_SIZE = 50 * 1024 * 1024
MAX_ZIP_ENTRIES = 2000
MAX_WORKSHEETS = 100
MAX_TOTAL_CELLS = 500000


def inspect_excel_file(uploaded_file):
    """
    Validate and inspect an XLSX file without executing macros.
    Returns worksheet metadata.
    """

    if uploaded_file.size > MAX_FILE_SIZE:
        raise ValueError("The file exceeds the 10 MB limit.")

    uploaded_file.seek(0)

    if not zipfile.is_zipfile(uploaded_file):
        raise ValueError("This is not a valid XLSX file.")

    uploaded_file.seek(0)

    with zipfile.ZipFile(uploaded_file, "r") as archive:

        entries = archive.infolist()

        if len(entries) > MAX_ZIP_ENTRIES:
            raise ValueError("The workbook contains too many internal files.")

        total_uncompressed = sum(item.file_size for item in entries)

        if total_uncompressed > MAX_UNCOMPRESSED_SIZE:
            raise ValueError("The workbook expands beyond the allowed limit.")

        required_files = {
            "[Content_Types].xml",
            "xl/workbook.xml",
        }

        available_files = set(archive.namelist())

        if not required_files.issubset(available_files):
            raise ValueError("The file does not have a valid Excel structure.")

    uploaded_file.seek(0)

    workbook = load_workbook(
        uploaded_file,
        read_only=True,
        data_only=False,
        keep_links=False
    )

    try:
        if len(workbook.worksheets) > MAX_WORKSHEETS:
            raise ValueError("The workbook has too many worksheets.")

        worksheet_data = []
        total_cells = 0

        for position, sheet in enumerate(workbook.worksheets):

            rows = 0
            columns = 0
            formula_count = 0
            cell_count = 0

            for row in sheet.iter_rows():

                for cell in row:
                    cell_count += 1

                    if cell.data_type == "f":
                        formula_count += 1

                    if cell.value is not None:
                        rows = max(rows, cell.row)
                        columns = max(columns, cell.column)

                    total_cells += 1

                    if total_cells > MAX_TOTAL_CELLS:
                        raise ValueError(
                            "The workbook contains too many cells."
                        )

            worksheet_data.append({
                "name": sheet.title,
                "position": position,
                "max_row": rows,
                "max_column": columns,
                "formula_count": formula_count,
                "cell_count": cell_count,
            })

        return worksheet_data

    finally:
        workbook.close()
        uploaded_file.seek(0)

class WorkbookUploadView(generics.GenericAPIView):

    serializer_class = WorkbookUploadSerializer

    permission_classes = [IsAuthenticated]

    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, *args, **kwargs):

        serializer = self.get_serializer(data=request.data)

        if not serializer.is_valid():
            return Response(
                serializer.errors,
                status=status.HTTP_400_BAD_REQUEST
            )

        uploaded_file = serializer.validated_data["file"]
        workbook = None

        try:
            # Inspect the Excel workbook first
            worksheet_data = inspect_excel_file(uploaded_file)

            # Save workbook and worksheet records together
            with transaction.atomic():

                workbook = serializer.save(
                    owner=request.user,
                    file_size=uploaded_file.size
                )

                Worksheet.objects.bulk_create([
                    Worksheet(
                        workbook=workbook,
                        **sheet_data
                    )
                    for sheet_data in worksheet_data
                ])

            return Response({
                "success": True,
                "message": "Workbook uploaded and inspected successfully.",
                "workbook_id": str(workbook.id),
                "name": workbook.name,
                "worksheet_count": len(worksheet_data),
                "worksheets": worksheet_data,
            }, status=status.HTTP_201_CREATED)

        except (ValueError, zipfile.BadZipFile) as error:

            if workbook and workbook.file:
                workbook.file.delete(save=False)

            return Response(
                {
                    "success": False,
                    "error": str(error)
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        except Exception:
            logger.exception(
                'Unexpected error while processing workbook upload for user %s',
                request.user.pk,
            )

            if workbook and workbook.file:
                workbook.file.delete(save=False)

            return Response(
                {
                    "success": False,
                    "error": "The workbook could not be processed."
                },
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


class WorkbookListView(generics.ListAPIView):

    serializer_class = WorkbookListSerializer

    permission_classes = [IsAuthenticated]

    def get_queryset(self):
        return Workbook.objects.filter(
            owner=self.request.user
        ).prefetch_related('worksheets')


class WorkbookDetailView(generics.RetrieveDestroyAPIView):

    serializer_class = WorkbookListSerializer

    permission_classes = [IsAuthenticated]

    lookup_field = 'id'

    def get_queryset(self):
        return Workbook.objects.filter(
            owner=self.request.user
        ).prefetch_related('worksheets')

    def perform_destroy(self, instance):
        stored_file = instance.file
        instance.delete()
        if stored_file:
            stored_file.delete(save=False)


class WorkbookAnalysisCompleteView(generics.GenericAPIView):

    serializer_class = WorkbookListSerializer

    permission_classes = [IsAuthenticated]

    lookup_field = 'id'

    def get_queryset(self):
        return Workbook.objects.filter(
            owner=self.request.user
        ).prefetch_related('worksheets')

    def post(self, request, *args, **kwargs):
        workbook = self.get_object()
        workbook.status = 'completed'
        workbook.save(update_fields=['status', 'updated_at'])

        return Response(self.get_serializer(workbook).data)
