import json

from django.contrib.auth import get_user_model
from django.test import Client, TestCase


class AccountSessionTests(TestCase):
    def setUp(self):
        self.client = Client(enforce_csrf_checks=True)
        self.credentials = {
            'username': 'spreadsheet_user',
            'password': 'Strong-Mango-934!',
        }

    def _csrf_token(self):
        response = self.client.get('/api/csrf/')
        self.assertEqual(response.status_code, 200)
        return self.client.cookies['csrftoken'].value

    def test_registration_creates_a_session(self):
        token = self._csrf_token()

        response = self.client.post(
            '/api/auth/register/',
            data=json.dumps(self.credentials),
            content_type='application/json',
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.json()['user']['username'], 'spreadsheet_user')
        self.assertTrue(
            get_user_model().objects.filter(username='spreadsheet_user').exists()
        )
        self.assertTrue(self.client.get('/api/auth/session/').json()['authenticated'])

    def test_login_and_logout_manage_the_session(self):
        user = get_user_model().objects.create_user(**self.credentials)
        token = self._csrf_token()

        response = self.client.post(
            '/api/auth/login/',
            data=json.dumps(self.credentials),
            content_type='application/json',
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['user']['username'], user.username)

        response = self.client.post(
            '/api/auth/logout/',
            data='{}',
            content_type='application/json',
            HTTP_X_CSRFTOKEN=token,
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(self.client.get('/api/auth/session/').json()['authenticated'])

    def test_login_requires_csrf_token(self):
        get_user_model().objects.create_user(**self.credentials)

        response = self.client.post(
            '/api/auth/login/',
            data=json.dumps(self.credentials),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 403)
