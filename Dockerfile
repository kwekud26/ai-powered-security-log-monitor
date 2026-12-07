FROM node:24.13.0-bookworm-slim AS ui
WORKDIR /build
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci --ignore-scripts --no-fund --no-audit
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim-trixie
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 SENTINELWATCH_HOST=0.0.0.0 PORT=8000
WORKDIR /app
COPY requirements-web.txt ./
RUN apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/* \
    && python -m pip install --no-cache-dir --upgrade pip==26.3 \
    && python -m pip install --no-cache-dir -r requirements-web.txt \
    && python -m pip uninstall --yes setuptools pip \
    && groupadd --gid 10001 sentinelwatch \
    && useradd --uid 10001 --gid 10001 --no-create-home sentinelwatch
COPY monitor.py ./
COPY sentinelwatch/ ./sentinelwatch/
COPY --from=ui /build/dist/ ./frontend/dist/
USER 10001:10001
EXPOSE 8000
CMD ["python", "-m", "sentinelwatch"]
