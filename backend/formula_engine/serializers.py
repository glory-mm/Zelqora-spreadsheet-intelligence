from rest_framework import serializers
from .models import FormulaRecord


class FormulaRecordSerializer(serializers.ModelSerializer):

    worksheet_name = serializers.CharField(
        source='worksheet.name',
        read_only=True
    )

    class Meta:
        model = FormulaRecord
        fields = [
            'id',
            'worksheet_name',
            'cell_address',
            'formula_text',
            'extracted_at',
        ]