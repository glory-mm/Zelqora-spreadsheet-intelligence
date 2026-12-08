from rest_framework.decorators import api_view
from rest_framework.response import Response
from django.utils import timezone
from django.views.decorators.csrf import ensure_csrf_cookie


@api_view(['GET'])
def health_check(request):
    return Response({
        'success': True,
        'application': 'Zelqora',
        'message': 'Zelqora backend is running successfully!',
        'status': 'healthy',
        'timestamp': timezone.now().isoformat()
    })


@ensure_csrf_cookie
@api_view(['GET'])
def csrf_token(request):
    return Response({
        'success': True,
        'message': 'CSRF cookie set successfully.'
    })