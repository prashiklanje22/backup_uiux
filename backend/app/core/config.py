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

<<<<<<< HEAD
=======
    # ── Internationalisation (i18n) ────────────────────────────────────────────
    # Comma-separated list of locales the deployment supports. First item is the
    # fallback for any user with no explicit locale set. Example: "en,hi,mr".
    LOCALES_ENABLED:  str = "en,hi"
    DEFAULT_LOCALE:   str = "en"
    # Number / currency grouping style — deployment-wide, not per-user:
    #   IND = Indian grouping (1,00,000.00)
    #   INT = International grouping (100,000.00)
    NUMBER_FORMAT:    str = "IND"        # IND | INT

    # ── Search (OpenSearch) ────────────────────────────────────────────────────
    # Dedicated OpenSearch cluster — records/documents/masters index, distinct
    # from the observability cluster used for logs. Dark-launched: rows still
    # accumulate in gfp_search_outbox regardless, so flipping ENABLED on/off
    # later never loses writes.
    SEARCH_ENABLED:       bool = False
    SEARCH_URL:           str  = "http://localhost:9210"
    SEARCH_INDEX_PREFIX:  str  = "gfp"           # indices are named f"{prefix}_records", ...
    SEARCH_USERNAME:      str  = ""
    SEARCH_PASSWORD:      str  = ""
    SEARCH_VERIFY_SSL:    bool = True
    SEARCH_BATCH_SIZE:    int  = 500            # rows drained per bulk push
    SEARCH_MAX_RETRIES:   int  = 5              # exponential backoff on IdP/network hiccups

    # ── Authentication mode ────────────────────────────────────────────────────
    # local = password checked against GFP DB (current behaviour)
    # oidc  = login delegated to an external Identity Provider (Keycloak) via OpenID Connect
    AUTH_MODE: str = "local"                           # local | oidc

    # ── Local TOTP MFA (only used when AUTH_MODE=local) ─────────────────────────
    MFA_ENABLED: bool = False                          # master switch for local TOTP
    MFA_ISSUER:  str  = "GFP Platform"                 # label shown inside the authenticator app
    # optional  = users opt in from their security settings
    # required  = every app user must enrol TOTP before they can proceed
    # admins    = only superusers / *_ADMIN user_types are forced to enrol
    MFA_ENFORCE: str  = "optional"                     # optional | required | admins
    MFA_CHALLENGE_TTL_MINUTES: int = 5                 # lifetime of the short-lived MFA/enrol token

    # ── OIDC / Keycloak (only used when AUTH_MODE=oidc) ─────────────────────────
    OIDC_ISSUER: str        = ""                       # e.g. http://192.168.1.50:8080/realms/gfp
    OIDC_CLIENT_ID: str      = ""
    OIDC_CLIENT_SECRET: str  = ""
    OIDC_REDIRECT_URI: str   = "http://localhost:8000/api/auth/oidc/callback"
    OIDC_SCOPES: str         = "openid profile email"
    OIDC_POST_LOGIN_REDIRECT: str = "http://localhost:5174/oidc/callback"  # SPA lands here with tokens
    OIDC_USERNAME_CLAIM: str = "preferred_username"    # claim used as GFP login_id
    OIDC_AUTO_PROVISION: bool = True                   # create a GFP user on first SSO login
    OIDC_DEFAULT_USER_TYPE: str = "DEVELOPER"          # user_type for auto-provisioned accounts
    OIDC_ALLOW_LOCAL_FALLBACK: bool = True             # keep DB password login as break-glass
    OIDC_VERIFY_SSL: bool = True                        # set False only for self-signed dev Keycloak

>>>>>>> origin/main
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
