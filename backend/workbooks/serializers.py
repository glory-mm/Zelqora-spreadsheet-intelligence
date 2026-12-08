
from rest_framework import serializers
from .models import Workbook, Worksheet


class WorkbookUploadSerializer(serializers.ModelSerializer):

    file = serializers.FileField()

    class Meta:
        model = Workbook
        fields = ['id', 'name', 'file']
        read_only_fields = ['id']

    def validate_file(self, uploaded_file):

        max_size = 10 * 1024 * 1024

        if uploaded_file.size > max_size:
            raise serializers.ValidationError(
                "File size must not exceed 10 MB."
            )

        if not uploaded_file.name.lower().endswith('.xlsx'):
            raise serializers.ValidationError(
                "Only .xlsx Excel files are supported."
            )

        return uploaded_file


class WorksheetSerializer(serializers.ModelSerializer):

    class Meta:
        model = Worksheet
        fields = [
            'id',
            'name',
            'position',
            'max_row',
            'max_column',
            'formula_count',
            'cell_count',
        ]


class WorkbookListSerializer(serializers.ModelSerializer):

    worksheets = WorksheetSerializer(many=True, read_only=True)

    class Meta:
        model = Workbook
        fields = [
            'id',
            'name',
            'file_size',
            'status',
            'uploaded_at',
            'updated_at',
            'worksheets',
        ]
