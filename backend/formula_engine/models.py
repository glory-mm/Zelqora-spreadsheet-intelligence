from django.db import models
from workbooks.models import Workbook, Worksheet


class FormulaRecord(models.Model):
    workbook = models.ForeignKey(
        Workbook,
        on_delete=models.CASCADE,
        related_name='formulas'
    )

    worksheet = models.ForeignKey(
        Worksheet,
        on_delete=models.CASCADE,
        related_name='formulas'
    )

    cell_address = models.CharField(max_length=30)

    formula_text = models.TextField()

    extracted_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['worksheet__position', 'cell_address']
        constraints = [
            models.UniqueConstraint(
                fields=['worksheet', 'cell_address'],
                name='unique_formula_per_worksheet_cell'
            )
        ]

    def __str__(self):
        return f"{self.worksheet.name}!{self.cell_address}"