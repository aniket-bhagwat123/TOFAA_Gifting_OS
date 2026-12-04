import json
from functools import lru_cache
from typing import Annotated, Any
from pydantic import BeforeValidator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


def parse_cors(v: Any) -> list[str]:
    """A JSON list or comma separated addresses. A browser's origin has no trailing slash, so it is removed."""
    if isinstance(v, str):
        v = v.strip()
        v = json.loads(v) if v.startswith("[") else v.split(",")
    if not isinstance(v, list):
        return []
    return [str(i).strip().rstrip("/") for i in v if str(i).strip()]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        case_sensitive=True,
        extra="ignore",
    )

    # App Settings
    ENVIRONMENT: str = "development"
    PROJECT_NAME: str = "TOFAA Gifting OS"
    API_V1_STR: str = "/api/v1"
    # NoDecode: parse_cors reads the raw text, so a plain address does not stop the app at start-up.
    BACKEND_CORS_ORIGINS: Annotated[list[str], NoDecode, BeforeValidator(parse_cors)] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:5173",
    ]
    FRONTEND_URL: str = "http://localhost:3000"

    # Every KAM can work on every client for now. When the manager role arrives, set this to
    # false so team_client_assignments decides which clients each KAM may open.
    KAM_ACCESS_ALL_CLIENTS: bool = True

    # Seconds a user's profile, a KAM's client list and a tenant's status are remembered, to skip
    # repeat database reads. Any successful write clears them. 0 turns the cache off.
    AUTH_CACHE_SECONDS: float = 15

    # How far ahead a client sees upcoming occasions (days). Clients get 15-20 days to plan gifts.
    UPCOMING_OCCASION_DAYS: int = 20

    # One-time secret that lets POST /api/v1/bootstrap/super-admin create the first super admin.
    # Leave it unset and that endpoint answers 404.
    BOOTSTRAP_SECRET: str | None = None

    # Local development only: use the key and address in .env, not the ones saved in the (shared) database.
    CONNECTION_USE_ENV: bool = False
    # Microsoft Graph mail. When all four are set it is used instead of Resend. Keep the secret out of Git.
    MS_TENANT_ID: str = ""
    MS_CLIENT_ID: str = ""
    MS_CLIENT_SECRET: str = ""
    MS_SENDER_EMAIL: str = ""
    # Resend delivery for tenant invitation emails.
    RESEND_API_KEY: str | None = None
    RESEND_FROM_EMAIL: str | None = None
    # Automatic emails to client users (gift request status, upcoming occasions). Off by default.
    EMAIL_NOTIFICATIONS_ENABLED: bool = False

    # Dashboard banners are managed in TOFAA CRM and read from it server to server (its live banners with audience ALL).
    # CRM_API_URL is the CRM backend's base address, e.g. http://127.0.0.1:8000 (empty = no banners are shown).
    # CRM_API_KEY must equal GIFTING_OS_API_KEY in the CRM backend. It stays on this server: never in the frontend.
    CRM_API_URL: str = ""
    CRM_API_KEY: str | None = None
    CRM_TIMEOUT_SECONDS: float = 5
    # 0 = ask the CRM on every dashboard load, so a banner uploaded or deleted there shows on the very next page open.
    # (The CRM keeps its own copy, cleared the moment any banner changes, so this stays fast.)
    CRM_BANNERS_CACHE_SECONDS: float = 0
    # People are mastered in the CRM too: every People change is saved there (same URL and key), with this time limit.
    CRM_PEOPLE_TIMEOUT_SECONDS: float = 20
    # How often to catch up with CRM people and groups even without a notice (seconds, 0 = never).
    CRM_SYNC_INTERVAL_SECONDS: float = 300
    # Lets CRM users act on gift requests. Off by default: the first action creates a hidden account for that user.
    CRM_KAM_ACTIONS_ENABLED: bool = False
    # The last rollout step: true stops KAMs using Gifting OS (they work in TOFAA CRM). Nothing is deleted.
    OS_KAM_LOGIN_DISABLED: bool = False

    # Supabase Settings
    SUPABASE_URL: str = "https://mock.supabase.co"
    SUPABASE_ANON_KEY: str = "mock-anon-key"
    SUPABASE_SERVICE_ROLE_KEY: str = "mock-service-role-key"

    # Supabase JWT Settings
    SUPABASE_JWT_SECRET: str = "mock-jwt-secret-for-development-and-testing-only"
    SUPABASE_JWT_ALGORITHM: str = "HS256"
    SUPABASE_JWT_AUDIENCE: str = "authenticated"
    SUPABASE_JWKS_URL: str | None = None

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.strip().lower() in {"production", "prod"}

    @model_validator(mode="after")
    def reject_unsafe_production_settings(self) -> "Settings":
        """Stop at startup rather than serve production on development secrets or plain HTTP.

        A default JWT secret is public in this repository, so it would let anyone forge a token.
        """
        if not self.is_production:
            return self
        problems = []
        if "mock" in self.SUPABASE_URL or "mock" in self.SUPABASE_ANON_KEY or "mock" in self.SUPABASE_SERVICE_ROLE_KEY:
            problems.append("Supabase URL and keys must be set")
        if self.SUPABASE_JWT_ALGORITHM == "HS256" and (
            "mock" in self.SUPABASE_JWT_SECRET or len(self.SUPABASE_JWT_SECRET) < 32
        ):
            problems.append("SUPABASE_JWT_SECRET must be a real secret of at least 32 characters")
        if not self.SUPABASE_URL.startswith("https://"):
            problems.append("SUPABASE_URL must use https")
        if not self.FRONTEND_URL.startswith("https://"):
            problems.append("FRONTEND_URL must use https")
        if any(origin == "*" or not origin.startswith("https://") for origin in self.BACKEND_CORS_ORIGINS):
            problems.append("BACKEND_CORS_ORIGINS must list https origins only")
        if self.CRM_API_URL and not self.CRM_API_URL.startswith("https://"):
            problems.append("CRM_API_URL must use https (the API key travels with every call)")
        if self.CRM_API_URL and len(self.CRM_API_KEY or "") < 32:
            problems.append("CRM_API_KEY must be set to a secret of at least 32 characters when CRM_API_URL is set")
        if problems:
            raise ValueError("Unsafe production settings: " + "; ".join(problems))
        return self


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
