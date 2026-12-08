
from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static

urlpatterns = [
    path('admin/', admin.site.urls),
    path('api/', include('core.urls')),
    path('api/auth/', include('accounts.urls')),
    path('api/workbooks/', include('workbooks.urls')),
    path('api/formulas/', include('formula_engine.urls')),
    path('api/dependencies/', include('dependency_engine.urls')),
    path('api/anomalies/', include('anomaly_engine.urls')),
]

if settings.DEBUG:
    urlpatterns += static(
        settings.MEDIA_URL,
        document_root=settings.MEDIA_ROOT
    )
