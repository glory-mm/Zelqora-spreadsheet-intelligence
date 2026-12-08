# Django backend configuration

The backend reads deployment settings from environment variables:

- `DJANGO_DEBUG` defaults to `true` for local development.
- `DJANGO_SECRET_KEY` should be set to a private, persistent key. Without one,
  local debug mode generates an ephemeral key; non-debug mode refuses to start.
- `DJANGO_ALLOWED_HOSTS` is a comma-separated list of hostnames for deployment.

Do not commit environment files or production credentials.
