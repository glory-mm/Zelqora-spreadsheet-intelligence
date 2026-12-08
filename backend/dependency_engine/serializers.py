
from rest_framework import serializers
from .models import CellDependency


class CellDependencySerializer(serializers.ModelSerializer):
    source_worksheet = serializers.CharField(
        source='worksheet.name',
        read_only=True
    )

    target_worksheet = serializers.CharField(
        source='target_worksheet.name',
        read_only=True
    )

    class Meta:
        model = CellDependency
        fields = [
            'id',
            'source_worksheet',
            'source_cell',
            'target_worksheet',
            'target_cell',
            'created_at',
        ]
