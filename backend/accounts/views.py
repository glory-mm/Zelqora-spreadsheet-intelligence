import json

from django.contrib.auth import authenticate, get_user_model, login, logout
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_protect
from django.views.decorators.http import require_GET, require_POST


def _read_json(request):
    try:
        payload = json.loads(request.body)
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None

    return payload if isinstance(payload, dict) else None


def _user_payload(user):
    return {
        'authenticated': True,
        'user': {'username': user.get_username()},
    }


@require_GET
def current_session(request):
    if not request.user.is_authenticated:
        return JsonResponse({'authenticated': False})

    return JsonResponse(_user_payload(request.user))


@require_POST
@csrf_protect
def sign_in(request):
    payload = _read_json(request)
    if payload is None:
        return JsonResponse(
            {'detail': 'A valid JSON request body is required.'},
            status=400,
        )

    username = payload.get('username')
    password = payload.get('password')
    if not isinstance(username, str) or not isinstance(password, str):
        return JsonResponse(
            {'detail': 'Username and password are required.'},
            status=400,
        )

    user = authenticate(request, username=username.strip(), password=password)
    if user is None:
        return JsonResponse(
            {'detail': 'Invalid username or password.'},
            status=401,
        )

    login(request, user)
    return JsonResponse(_user_payload(user))


@require_POST
@csrf_protect
def register(request):
    payload = _read_json(request)
    if payload is None:
        return JsonResponse(
            {'detail': 'A valid JSON request body is required.'},
            status=400,
        )

    username = payload.get('username')
    password = payload.get('password')
    if not isinstance(username, str) or not isinstance(password, str):
        return JsonResponse(
            {'detail': 'Username and password are required.'},
            status=400,
        )

    username = username.strip()
    User = get_user_model()
    if not username or len(username) > User._meta.get_field('username').max_length:
        return JsonResponse(
            {'detail': 'Enter a valid username.'},
            status=400,
        )

    user = User(username=username)
    try:
        validate_password(password, user=user)
    except ValidationError as error:
        return JsonResponse(
            {'detail': ' '.join(error.messages)},
            status=400,
        )

    try:
        with transaction.atomic():
            user = User.objects.create_user(username=username, password=password)
    except IntegrityError:
        return JsonResponse(
            {'detail': 'That username is already in use.'},
            status=400,
        )

    login(request, user)
    return JsonResponse(_user_payload(user), status=201)


@require_POST
@csrf_protect
def sign_out(request):
    logout(request)
    return JsonResponse({'authenticated': False})
