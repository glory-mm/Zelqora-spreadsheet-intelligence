
from django.urls import path

from .views import (
    DependencyExtractionView,
    DependencyListView,
    DependencyGraphView,
    CircularDependencyView,
    DependencyPathView,
    DependencyImpactView,
)

urlpatterns = [
    path(
        '<uuid:workbook_id>/extract/',
        DependencyExtractionView.as_view(),
        name='extract_dependencies'
    ),
    path(
        '<uuid:workbook_id>/',
        DependencyListView.as_view(),
        name='dependency_list'
    ),
    path(
        '<uuid:workbook_id>/graph/',
        DependencyGraphView.as_view(),
        name='dependency_graph'
    ),
    path(
        '<uuid:workbook_id>/circular/',
        CircularDependencyView.as_view(),
        name='circular_dependencies'
    ),
    path(
        '<uuid:workbook_id>/path/',
        DependencyPathView.as_view(),
        name='dependency_path'
    ),
    path(
        '<uuid:workbook_id>/impact/',
        DependencyImpactView.as_view(),
        name='dependency_impact'
    ),
]
