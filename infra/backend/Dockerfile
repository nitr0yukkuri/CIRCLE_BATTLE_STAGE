# Template: build with the backend directory as the context. See infra/README.md.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1

WORKDIR /app
RUN groupadd --system app && useradd --system --gid app --home-dir /app app

# requirements.txt must include uvicorn and the application dependencies.
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY --chown=app:app . .
USER app

ENV PORT=8000
EXPOSE 8000
CMD ["sh", "-c", "exec uvicorn \"${ASGI_APP:-app.main:app}\" --host 0.0.0.0 --port \"${PORT}\""]
