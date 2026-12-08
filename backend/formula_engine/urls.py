from django.urls import path
from .views import FormulaExtractionView, FormulaListView

urlpatterns = [
    path(
        '<uuid:workbook_id>/extract/',
        FormulaExtractionView.as_view(),
        name='extract_formulas'
    ),

    path(
        '<uuid:workbook_id>/',
        FormulaListView.as_view(),
        name='formula_list'
    ),
]