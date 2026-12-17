# Backend image: FastAPI + Uvicorn on Python 3.11.
FROM python:3.11-slim

WORKDIR /app

ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1

# Dependencies first, so this layer is only rebuilt when requirements change.
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

# Entry script: strip any Windows line endings (a CRLF-checked-out script
# fails inside Linux) and make it executable.
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN sed -i 's/\r$//' /docker-entrypoint.sh && chmod +x /docker-entrypoint.sh

# Run as an unprivileged user, not root. It owns only the upload folder
# (mounted as a volume in docker-compose.yml so documents survive restarts).
RUN useradd --create-home --uid 10001 appuser \
    && mkdir -p /app/storage/documents \
    && chown -R appuser:appuser /app/storage
USER appuser

EXPOSE 8000

HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=5 \
    CMD python -c "import os, urllib.request; urllib.request.urlopen(f'http://localhost:{os.environ.get(\"PORT\", \"8000\")}/api/health', timeout=3)"

ENTRYPOINT ["/docker-entrypoint.sh"]
