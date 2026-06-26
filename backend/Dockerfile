FROM python:3.11-slim

# Mirror host path structure so Path(__file__).parent.parent.parent.parent
# resolves to /project — matching how code finds frontend/src/generated
WORKDIR /project/backend

# System deps for asyncpg / psycopg2
RUN apt-get update && apt-get install -y --no-install-recommends \
    libpq-dev gcc && \
    rm -rf /var/lib/apt/lists/*

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copy application code
COPY app/ ./app/

# Uploads dir (bind-mounted from host in compose)
RUN mkdir -p uploads

EXPOSE 8000

CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000"]
