from django.urls import path

from . import views


urlpatterns = [
    path('session/', views.current_session, name='current_session'),
    path('login/', views.sign_in, name='sign_in'),
    path('register/', views.register, name='register'),
    path('logout/', views.sign_out, name='sign_out'),
]
