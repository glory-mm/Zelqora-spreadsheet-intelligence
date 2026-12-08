from django.db import models
from workbooks.models import Workbook, Worksheet


class CellDependency(models.Model):

    workbook = models.ForeignKey(
        Workbook,
        on_delete=models.CASCADE,
        related_name='dependencies'
    )

    worksheet = models.ForeignKey(
        Worksheet,
        on_delete=models.CASCADE,
        related_name='outgoing_dependencies'
    )

    source_cell = models.CharField(max_length=30)

    target_worksheet = models.ForeignKey(
        Worksheet,
        on_delete=models.CASCADE,
        related_name='incoming_dependencies'
    )

    target_cell = models.CharField(max_length=30)

    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=[
                    'worksheet',
                    'source_cell',
                    'target_worksheet',
                    'target_cell'
                ],
                name='unique_cell_dependency'
            )
        ]

    def __str__(self):
        return (
            f"{self.worksheet.name}!{self.source_cell} "
            f"depends on "
            f"{self.target_worksheet.name}!{self.target_cell}"
        )