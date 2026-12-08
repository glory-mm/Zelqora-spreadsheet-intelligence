import logging

from django.shortcuts import get_object_or_404

from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework import status

from workbooks.models import Workbook
from .services import (
    analyze_formula_patterns,
    detect_hardcoded_values,
    detect_missing_formulas,
    detect_inconsistent_formulas,
    detect_broken_formula_references,
)
from .data_quality import (
    InvalidDuplicateColumnSelection,
    OUTLIER_METHODS,
    analyze_workbook_data_quality,
)


logger = logging.getLogger(__name__)


class FormulaPatternAnalysisView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, workbook_id):

        workbook = get_object_or_404(
            Workbook,
            id=workbook_id,
            owner=request.user
        )

        result = analyze_formula_patterns(workbook)

        return Response({
            "success": True,
            "workbook": workbook.name,
            **result
        }, status=status.HTTP_200_OK)
        
class HardcodedValueDetectionView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, workbook_id):

        workbook = get_object_or_404(
            Workbook,
            id=workbook_id,
            owner=request.user
        )

        result = detect_hardcoded_values(workbook)

        return Response({
            "success": True,
            "workbook": workbook.name,
            **result
        }, status=status.HTTP_200_OK)
        

class MissingFormulaDetectionView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, workbook_id):

        workbook = get_object_or_404(
            Workbook,
            id=workbook_id,
            owner=request.user
        )

        result = detect_missing_formulas(workbook)

        return Response({
            "success": True,
            "workbook": workbook.name,
            **result
        }, status=status.HTTP_200_OK)


class InconsistentFormulaDetectionView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, workbook_id):
        workbook = get_object_or_404(
            Workbook,
            id=workbook_id,
            owner=request.user
        )

        result = detect_inconsistent_formulas(workbook)

        return Response({
            "success": True,
            "workbook": workbook.name,
            **result
        }, status=status.HTTP_200_OK)
        
class BrokenFormulaReferenceDetectionView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, workbook_id):
        workbook = get_object_or_404(
            Workbook,
            id=workbook_id,
            owner=request.user
        )

        result = detect_broken_formula_references(workbook)

        return Response({
            "success": True,
            "workbook": workbook.name,
            **result
        }, status=status.HTTP_200_OK)


class DataQualityAnalysisView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, workbook_id):
        workbook = get_object_or_404(
            Workbook,
            id=workbook_id,
            owner=request.user
        )

        outlier_method = request.query_params.get('outlier_method', 'iqr')
        if outlier_method not in OUTLIER_METHODS:
            return Response(
                {'detail': 'Choose a supported numerical outlier method.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            missing_threshold = float(
                request.query_params.get('missing_threshold', '50')
            )
        except ValueError:
            return Response(
                {'detail': 'Missing-value threshold must be a number from 1 to 100.'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if not 1 <= missing_threshold <= 100:
            return Response(
                {'detail': 'Missing-value threshold must be from 1 to 100.'},
                status=status.HTTP_400_BAD_REQUEST,
            )

        selected_duplicate_columns = set()
        for token in request.query_params.getlist('duplicate_columns'):
            parts = token.split(':', 1)
            if len(parts) != 2:
                return Response(
                    {'detail': 'Selected columns must use worksheet:column indexes.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            try:
                worksheet_index, column_index = map(int, parts)
            except ValueError:
                return Response(
                    {'detail': 'Selected columns must use numeric worksheet and column indexes.'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            selected_duplicate_columns.add(
                (worksheet_index, column_index)
            )

        try:
            result = analyze_workbook_data_quality(
                workbook,
                selected_duplicate_columns=selected_duplicate_columns,
                outlier_method=outlier_method,
                missing_threshold=missing_threshold,
            )
        except InvalidDuplicateColumnSelection as error:
            return Response(
                {'detail': str(error)},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except Exception:
            logger.exception(
                'Unable to analyze data quality for workbook %s.',
                workbook.id,
            )
            return Response(
                {'detail': 'Unable to analyze workbook data quality.'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR,
            )

        return Response({
            'success': True,
            **result,
        }, status=status.HTTP_200_OK)

