# Template: build with the backend directory as the context. See infra/README.md.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

WORKDIR /app
RUN groupadd --system app && useradd --system --gid app --home-dir /app app
RUN apt-get update && apt-get install -y --no-install-recommends fonts-noto-cjk libatomic1 \
    && rm -rf /var/lib/apt/lists/*

# requirements.txt must include uvicorn and the application dependencies.
COPY requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
RUN if python -c 'import importlib.util; assert importlib.util.find_spec("playwright")' 2>/dev/null; then python -m playwright install --with-deps chromium; fi
COPY --chown=app:app . .
USER app

ENV PORT=8000
EXPOSE 8000
CMD ["sh", "-c", "exec uvicorn \"${ASGI_APP:-app.main:app}\" --host 0.0.0.0 --port \"${PORT}\""]
