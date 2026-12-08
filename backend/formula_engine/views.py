import logging

from django.shortcuts import get_object_or_404
from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework import status

from workbooks.models import Workbook
from .services import extract_workbook_formulas
from .serializers import FormulaRecordSerializer
from .models import FormulaRecord

logger = logging.getLogger(__name__)


class FormulaExtractionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, workbook_id):

        workbook = get_object_or_404(
            Workbook,
            id=workbook_id,
            owner=request.user
        )

        try:
            extracted_count = extract_workbook_formulas(workbook)

            return Response({
                "success": True,
                "message": "Formula extraction completed successfully.",
                "workbook_id": str(workbook.id),
                "workbook_name": workbook.name,
                "formulas_extracted": extracted_count
            }, status=status.HTTP_200_OK)

        except Exception:
            logger.exception(
                'Formula extraction failed for workbook %s',
                workbook.pk,
            )
            return Response({
                "success": False,
                "error": "Formula extraction failed."
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            
class FormulaListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, workbook_id):

        workbook = get_object_or_404(
            Workbook,
            id=workbook_id,
            owner=request.user
        )

        formulas = FormulaRecord.objects.filter(
            workbook=workbook
        ).select_related('worksheet')

        serializer = FormulaRecordSerializer(
            formulas,
            many=True
        )

        return Response({
            "success": True,
            "workbook": workbook.name,
            "formula_count": formulas.count(),
            "formulas": serializer.data
        }, status=status.HTTP_200_OK)