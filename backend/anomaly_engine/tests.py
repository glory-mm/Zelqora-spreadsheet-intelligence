from datetime import datetime
from io import BytesIO
from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from openpyxl import Workbook as ExcelWorkbook

from workbooks.models import Workbook


class DataQualityAnalysisTests(TestCase):
    def test_analysis_reports_reviewable_quality_findings(self):
        excel_workbook = ExcelWorkbook()
        worksheet = excel_workbook.active
        worksheet.append(['Date', 'Score', 'Status', 'Optional'])
        for index, (day, score, status, optional) in enumerate((
                (1, 10, 'open', 'flag'),
                (2, 11, 'open', None),
                (3, 12, 'open', None),
                (4, 13, 'open', None),
                (5, 14, 'open', None),
                ('not-a-date', 500, 'open', None),
                (2, 11, 'open', None),
                (8, None, 'open', None),
                (9, '17', 'open', None),
        )):
            if index == 3:
                worksheet.append([None, None, None, None])
            date_value = (
                datetime(2025, 1, day)
                if isinstance(day, int)
                else day
            )
            worksheet.append([date_value, score, status, optional])

        content = BytesIO()
        excel_workbook.save(content)
        excel_workbook.close()

        owner = get_user_model().objects.create_user(
            username='quality_owner',
            password='pass',
        )

        with TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                workbook = Workbook.objects.create(
                    owner=owner,
                    name='Quality sample.xlsx',
                    file=SimpleUploadedFile(
                        'quality_sample.xlsx',
                        content.getvalue(),
                        content_type=(
                            'application/vnd.openxmlformats-officedocument.'
                            'spreadsheetml.sheet'
                        ),
                    ),
                )
                self.client.force_login(owner)

                response = self.client.get(
                    f'/api/anomalies/{workbook.id}/data-quality/'
                )
                selected_response = self.client.get(
                    f'/api/anomalies/{workbook.id}/data-quality/'
                    '?duplicate_columns=0%3A1&outlier_method=modified_zscore'
                    '&missing_threshold=25'
                )
                invalid_column_response = self.client.get(
                    f'/api/anomalies/{workbook.id}/data-quality/'
                    '?duplicate_columns=0%3A99'
                )
                invalid_method_response = self.client.get(
                    f'/api/anomalies/{workbook.id}/data-quality/'
                    '?outlier_method=unknown'
                )

        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertEqual(result['summary']['duplicate_records'], 1)
        self.assertEqual(result['summary']['duplicate_column_values'], 0)
        self.assertEqual(result['summary']['missing_values'], 9)
        self.assertEqual(result['summary']['missing_records'], 1)
        self.assertEqual(result['summary']['high_missing_columns'], 1)
        self.assertEqual(result['summary']['invalid_dates'], 1)
        self.assertEqual(result['summary']['numeric_outliers'], 1)
        self.assertEqual(result['summary']['inconsistent_types'], 1)
        self.assertTrue(all(
            finding['severity'] == 'review'
            for finding in result['findings']
        ))

        self.assertEqual(selected_response.status_code, 200)
        selected_result = selected_response.json()
        self.assertEqual(
            selected_result['summary']['duplicate_column_values'],
            1,
        )
        self.assertEqual(
            selected_result['outlier_method'],
            'modified_zscore',
        )
        self.assertEqual(selected_result['summary']['numeric_outliers'], 1)
        modified_outlier = next(
            finding for finding in selected_result['findings']
            if finding['type'] == 'numeric_outliers'
        )
        self.assertIn('Modified Z-score', modified_outlier['reason'])
        self.assertEqual(
            selected_result['missing_threshold_percent'],
            25,
        )
        self.assertEqual(invalid_column_response.status_code, 400)
        self.assertEqual(invalid_method_response.status_code, 400)

    def test_zscore_method_explains_standard_deviation_outlier(self):
        excel_workbook = ExcelWorkbook()
        worksheet = excel_workbook.active
        worksheet.append(['Amount'])
        for value in [1] * 10 + [100]:
            worksheet.append([value])

        content = BytesIO()
        excel_workbook.save(content)
        excel_workbook.close()
        owner = get_user_model().objects.create_user(
            username='zscore_owner',
            password='pass',
        )

        with TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                workbook = Workbook.objects.create(
                    owner=owner,
                    name='Z-score sample.xlsx',
                    file=SimpleUploadedFile(
                        'zscore_sample.xlsx',
                        content.getvalue(),
                    ),
                )
                self.client.force_login(owner)
                response = self.client.get(
                    f'/api/anomalies/{workbook.id}/data-quality/'
                    '?outlier_method=zscore'
                )

        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertEqual(result['summary']['numeric_outliers'], 1)
        outlier = next(
            finding for finding in result['findings']
            if finding['type'] == 'numeric_outliers'
        )
        self.assertIn('Z-score', outlier['reason'])
        self.assertIn('3.0 threshold', outlier['reason'])

    def test_analysis_is_private_to_the_workbook_owner(self):
        owner = get_user_model().objects.create_user(
            username='quality_private_owner',
            password='pass',
        )
        other_user = get_user_model().objects.create_user(
            username='quality_other_user',
            password='pass',
        )
        workbook = Workbook.objects.create(
            owner=owner,
            name='Private workbook.xlsx',
            file='workbooks/private.xlsx',
        )
        self.client.force_login(other_user)

        response = self.client.get(
            f'/api/anomalies/{workbook.id}/data-quality/'
        )

        self.assertEqual(response.status_code, 404)
