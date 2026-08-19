from pydantic_settings import BaseSettings
from typing import Optional


class Settings(BaseSettings):
    DATABASE_URL: str
    SECRET_KEY: str = "changeme"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7
    HOST: str = "0.0.0.0"
    PORT: int = 8000
    ALLOWED_ORIGINS: str = "*"
    APP_NAME: str = "GFP Platform"
    APP_VERSION: str = "1.0.0"
    DEBUG: bool = True

    # AI / SQL Bot
    LLM_ENABLED:  bool = True
    LLM_BASE_URL: str  = ""
    LLM_API_KEY:  str  = ""
    CHAT_MODEL:   str  = "llama3.1:8b"
    LLM_TIMEOUT:  int  = 55   # seconds per streaming read

    # Custom Pages AI assistant (uses same LLM_BASE_URL + LLM_API_KEY)
    CUSTOM_PAGES_MODEL:   str = "llama3.1:8b"
    CUSTOM_PAGES_TIMEOUT: int = 300

    # Regex AI generator (uses same LLM_BASE_URL + LLM_API_KEY)
    REGEX_MODEL: str = "llama3.1:8b"

    # Table & View Designer AI (uses same LLM_BASE_URL + LLM_API_KEY)
    TABLE_DESIGNER_MODEL:   str = "llama3.1:8b"
    TABLE_DESIGNER_TIMEOUT: int = 60

    # Display SQL AI assistant (form-load SQL that populates display-only fields)
    DISPLAY_SQL_MODEL:   str = "llama3.1:8b"
    DISPLAY_SQL_TIMEOUT: int = 60

    # Field-level encryption (Fernet symmetric key)
    # Generate with: python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
    FIELD_ENCRYPTION_KEY: str = ""

    # Document-file encryption at rest (Fernet). Falls back to FIELD_ENCRYPTION_KEY if blank.
    DOC_ENCRYPTION_KEY: str = ""

    # Redis / cache
    REDIS_ENABLED: bool = False
    REDIS_URL: str = "redis://localhost:6379/0"
    REDIS_PASSWORD: Optional[str] = None
    CACHE_TTL_DEFAULT: int = 300          # seconds; per-call ttl overrides this
    CACHE_KEY_PREFIX: str = "gfp:"        # namespace so we never touch other keys

    # Document generation — HTML→PDF engine
    # auto = try WeasyPrint, fall back to xhtml2pdf (dev-safe on Windows)
    PDF_ENGINE: str = "auto"              # auto | weasyprint | xhtml2pdf

    # ── Observability (OpenTelemetry via vg_telemetry) ─────────────────────────
    OTEL_ENABLED:  bool = False                       # master switch
    OTEL_SERVICE_NAME: str = "gfp"
    OTEL_EXPORTER_OTLP_ENDPOINT: str = "http://localhost:4317"   # collector / Jaeger
    OTEL_ENVIRONMENT: str = "dev"                      # deployment.environment tag
    OTEL_CONSOLE:  bool = False                        # print spans to stdout (local test)
    OTEL_OTLP:     bool = True                         # ship to the endpoint

    class Config:
        env_file = ".env"
        extra = "ignore"


settings = Settings()
