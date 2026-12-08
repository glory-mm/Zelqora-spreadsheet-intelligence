
import uuid
import os

from django.db import models
from django.conf import settings


def workbook_upload_path(instance, filename):
    extension = os.path.splitext(filename)[1].lower()
    return f"workbooks/{instance.owner_id}/{uuid.uuid4()}{extension}"


class Workbook(models.Model):

    STATUS_CHOICES = [
        ('uploaded', 'Uploaded'),
        ('processing', 'Processing'),
        ('completed', 'Completed'),
        ('failed', 'Failed'),
    ]

    id = models.UUIDField(
        primary_key=True,
        default=uuid.uuid4,
        editable=False
    )

    owner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name='workbooks'
    )

    name = models.CharField(max_length=255)

    file = models.FileField(
        upload_to=workbook_upload_path
    )

    file_size = models.PositiveBigIntegerField(default=0)

    status = models.CharField(
        max_length=20,
        choices=STATUS_CHOICES,
        default='uploaded'
    )

    uploaded_at = models.DateTimeField(auto_now_add=True)

    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-uploaded_at']

    def __str__(self):
        return self.name


class Worksheet(models.Model):

    workbook = models.ForeignKey(
        Workbook,
        on_delete=models.CASCADE,
        related_name='worksheets'
    )

    name = models.CharField(max_length=255)

    position = models.PositiveIntegerField()

    max_row = models.PositiveIntegerField(default=0)

    max_column = models.PositiveIntegerField(default=0)

    formula_count = models.PositiveIntegerField(default=0)

    cell_count = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['position']
        constraints = [
            models.UniqueConstraint(
                fields=['workbook', 'position'],
                name='unique_worksheet_position'
            )
        ]

    def __str__(self):
        return f"{self.workbook.name} - {self.name}"
