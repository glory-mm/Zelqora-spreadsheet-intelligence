import logging

import networkx as nx

from django.shortcuts import get_object_or_404

from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework import status
from .models import CellDependency
from .serializers import CellDependencySerializer


from workbooks.models import Workbook
from .services import (
    extract_dependencies,
    build_dependency_graph,
    detect_circular_dependencies,
    trace_downstream_dependencies,
    analyze_dependency_impact,
    
)

logger = logging.getLogger(__name__)


class DependencyExtractionView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, workbook_id):

        workbook = get_object_or_404(
            Workbook,
            id=workbook_id,
            owner=request.user
        )

        try:
            dependency_count = extract_dependencies(workbook)

            return Response({
                "success": True,
                "message": "Dependency extraction completed successfully.",
                "workbook_id": str(workbook.id),
                "workbook_name": workbook.name,
                "dependencies_extracted": dependency_count
            }, status=status.HTTP_200_OK)

        except Exception:
            logger.exception(
                'Dependency extraction failed for workbook %s',
                workbook.pk,
            )
            return Response({
                "success": False,
                "error": "Dependency extraction failed."
            }, status=status.HTTP_500_INTERNAL_SERVER_ERROR)
            
class DependencyListView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, workbook_id):
        workbook = get_object_or_404(
            Workbook,
            id=workbook_id,
            owner=request.user
        )

        dependencies = CellDependency.objects.filter(
            workbook=workbook
        ).select_related(
            'worksheet',
            'target_worksheet'
        )

        serializer = CellDependencySerializer(
            dependencies,
            many=True
        )

        return Response({
            "success": True,
            "workbook": workbook.name,
            "dependency_count": dependencies.count(),
            "dependencies": serializer.data
        }, status=status.HTTP_200_OK)
        

class DependencyGraphView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, workbook_id):

        workbook = get_object_or_404(
            Workbook,
            id=workbook_id,
            owner=request.user
        )

        graph = build_dependency_graph(workbook)

        nodes = [
            {"id": node}
            for node in graph.nodes()
        ]

        edges = [
            {
                "source": source,
                "target": target
            }
            for source, target in graph.edges()
        ]

        return Response({
            "success": True,
            "workbook": workbook.name,
            "node_count": graph.number_of_nodes(),
            "edge_count": graph.number_of_edges(),
            "is_acyclic": nx.is_directed_acyclic_graph(graph),
            "nodes": nodes,
            "edges": edges
        }, status=status.HTTP_200_OK)
        

class CircularDependencyView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, workbook_id):

        workbook = get_object_or_404(
            Workbook,
            id=workbook_id,
            owner=request.user
        )

        result = detect_circular_dependencies(workbook)

        return Response({
            "success": True,
            "workbook": workbook.name,
            **result
        }, status=status.HTTP_200_OK)

class DependencyPathView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, workbook_id):
        workbook = get_object_or_404(
            Workbook,
            id=workbook_id,
            owner=request.user
        )

        cell = request.query_params.get('cell')

        if not cell:
            return Response(
                {
                    "success": False,
                    "error": "Provide a cell parameter, e.g. ?cell=Sales!B2."
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        result = trace_downstream_dependencies(
            workbook,
            cell.strip()
        )

        return Response({
            "success": True,
            "workbook": workbook.name,
            **result
        }, status=status.HTTP_200_OK)
        
class DependencyImpactView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, workbook_id):

        workbook = get_object_or_404(
            Workbook,
            id=workbook_id,
            owner=request.user
        )

        cell = request.query_params.get('cell')

        if not cell:
            return Response(
                {
                    "success": False,
                    "error": "Provide a cell parameter, e.g. ?cell=Sales!B2."
                },
                status=status.HTTP_400_BAD_REQUEST
            )

        result = analyze_dependency_impact(
            workbook,
            cell.strip()
        )

        return Response({
            "success": True,
            "workbook": workbook.name,
            **result
        }, status=status.HTTP_200_OK)

