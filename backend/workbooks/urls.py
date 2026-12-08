
from django.urls import path
from . import views

urlpatterns = [
    path(
        'upload/',
        views.WorkbookUploadView.as_view(),
        name='upload_workbook'
    ),

    path(
        '',
        views.WorkbookListView.as_view(),
        name='workbook_list'
    ),

    path(
        '<uuid:id>/analysis-completed/',
        views.WorkbookAnalysisCompleteView.as_view(),
        name='workbook_analysis_complete'
    ),

    path(
        '<uuid:id>/',
        views.WorkbookDetailView.as_view(),
        name='workbook_detail'
    ),
]
