from django.urls import path

from .views import (
    FormulaPatternAnalysisView,
    HardcodedValueDetectionView,
    MissingFormulaDetectionView,
    InconsistentFormulaDetectionView,
    BrokenFormulaReferenceDetectionView,
    DataQualityAnalysisView,
)

urlpatterns = [
    path(
        '<uuid:workbook_id>/patterns/',
        FormulaPatternAnalysisView.as_view(),
        name='formula_pattern_analysis'
    ),

    path(
        '<uuid:workbook_id>/hardcoded/',
        HardcodedValueDetectionView.as_view(),
        name='hardcoded_value_detection'
    ),

    path(
        '<uuid:workbook_id>/missing/',
        MissingFormulaDetectionView.as_view(),
        name='missing_formula_detection'
    ),

    path(
        '<uuid:workbook_id>/inconsistent/',
        InconsistentFormulaDetectionView.as_view(),
        name='inconsistent_formula_detection'
    ),
    
    path(
    '<uuid:workbook_id>/broken-references/',
    BrokenFormulaReferenceDetectionView.as_view(),
    name='broken_formula_reference_detection'
    ),

    path(
        '<uuid:workbook_id>/data-quality/',
        DataQualityAnalysisView.as_view(),
        name='data_quality_analysis',
    ),
]