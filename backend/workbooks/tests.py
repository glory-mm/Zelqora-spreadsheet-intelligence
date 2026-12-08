import os
from tempfile import TemporaryDirectory
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings

from .models import Workbook


class WorkbookListTests(TestCase):
    def test_signed_in_user_only_sees_their_workbooks(self):
        user_model = get_user_model()
        owner = user_model.objects.create_user(username='owner', password='pass')
        other_user = user_model.objects.create_user(
            username='other_owner',
            password='pass',
        )
        Workbook.objects.create(
            owner=owner,
            name='Owned workbook',
            file='workbooks/owner.xlsx',
        )
        Workbook.objects.create(
            owner=other_user,
            name='Private workbook',
            file='workbooks/private.xlsx',
        )
        self.client.force_login(owner)

        response = self.client.get('/api/workbooks/')

        self.assertEqual(response.status_code, 200)
        self.assertEqual([item['name'] for item in response.json()], ['Owned workbook'])


class WorkbookUploadErrorTests(TestCase):
    def test_unexpected_processing_error_returns_server_error(self):
        user_model = get_user_model()
        owner = user_model.objects.create_user(username='upload_owner', password='pass')
        self.client.force_login(owner)

        with self.assertLogs('workbooks.views', level='ERROR'):
            with patch(
                'workbooks.views.inspect_excel_file',
                side_effect=RuntimeError('unexpected processing failure'),
            ):
                response = self.client.post(
                    '/api/workbooks/upload/',
                    {
                        'name': 'workbook.xlsx',
                        'file': SimpleUploadedFile('workbook.xlsx', b'valid-xlsx'),
                    },
                )

        self.assertEqual(response.status_code, 500)
        self.assertEqual(
            response.json()['error'],
            'The workbook could not be processed.',
        )


class WorkbookAnalysisCompleteTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.owner = user_model.objects.create_user(
            username='analysis_owner',
            password='pass',
        )
        self.other_owner = user_model.objects.create_user(
            username='other_analysis_owner',
            password='pass',
        )
        self.workbook = Workbook.objects.create(
            owner=self.owner,
            name='Analysis workbook',
            file='workbooks/analysis.xlsx',
        )

    def test_completion_is_saved_and_returned(self):
        self.client.force_login(self.owner)

        response = self.client.post(
            f'/api/workbooks/{self.workbook.id}/analysis-completed/'
        )

        self.workbook.refresh_from_db()
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.workbook.status, 'completed')
        self.assertEqual(response.json()['status'], 'completed')
        self.assertEqual(
            response.json()['updated_at'],
            self.workbook.updated_at.isoformat().replace('+00:00', 'Z'),
        )

    def test_cannot_complete_another_users_workbook(self):
        self.client.force_login(self.other_owner)

        response = self.client.post(
            f'/api/workbooks/{self.workbook.id}/analysis-completed/'
        )

        self.assertEqual(response.status_code, 404)


class WorkbookDeleteTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.owner = user_model.objects.create_user(
            username='delete_owner',
            password='pass',
        )
        self.other_owner = user_model.objects.create_user(
            username='other_delete_owner',
            password='pass',
        )

    def test_owner_can_delete_workbook_and_uploaded_file(self):
        with TemporaryDirectory() as media_root:
            with override_settings(MEDIA_ROOT=media_root):
                workbook = Workbook.objects.create(
                    owner=self.owner,
                    name='Wrong workbook',
                    file=SimpleUploadedFile('wrong.xlsx', b'workbook-data'),
                )
                file_path = workbook.file.path
                self.client.force_login(self.owner)

                response = self.client.delete(
                    f'/api/workbooks/{workbook.id}/'
                )

                self.assertEqual(response.status_code, 204)
                self.assertFalse(Workbook.objects.filter(id=workbook.id).exists())
                self.assertFalse(os.path.exists(file_path))

    def test_user_cannot_delete_another_users_workbook(self):
        workbook = Workbook.objects.create(
            owner=self.owner,
            name='Private workbook',
            file='workbooks/private.xlsx',
        )
        self.client.force_login(self.other_owner)

        response = self.client.delete(f'/api/workbooks/{workbook.id}/')

        self.assertEqual(response.status_code, 404)
        self.assertTrue(Workbook.objects.filter(id=workbook.id).exists())
