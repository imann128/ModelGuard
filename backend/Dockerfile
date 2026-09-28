# Punch-list item 6: containerize the app itself. docker-compose.yml
# previously ran only Postgres; this is the backend half of closing that.
#
# Single stage is deliberate here (unlike the frontend's build/serve split):
# there's no separate "build output" to discard afterward -- the interpreter
# that runs the app is the same one that needs to be in the final image, so
# a multi-stage split would only be buying smaller image size, not
# correctness, and this is a course/demo deployment, not a
# size-optimization exercise.
FROM python:3.11-slim

WORKDIR /app

# PYTHONUNBUFFERED so uvicorn/print output reaches `docker logs` immediately
# instead of sitting in a buffer; PIP_NO_CACHE_DIR keeps the image smaller
# (a rebuild reinstalls from the layer cache below, not pip's own cache).
ENV PYTHONUNBUFFERED=1 \
    PYTHONDONTWRITEBYTECODE=1 \
    PIP_NO_CACHE_DIR=1

# Dependencies in their own layer, copied before the rest of the source:
# `docker build` only re-runs `pip install` when requirements.txt itself
# changes, not on every source edit.
COPY requirements.txt .
RUN pip install -r requirements.txt

COPY . .

EXPOSE 8000

COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

ENTRYPOINT ["/docker-entrypoint.sh"]
