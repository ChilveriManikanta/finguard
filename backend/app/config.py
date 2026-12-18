import os

APP_ENV = os.getenv("FINGUARD_ENV", "development").lower()


def _production_secret(name: str, min_length: int) -> str:
    value = os.getenv(name)
    if not value:
        raise RuntimeError(f"{name} must be set when FINGUARD_ENV=production")
    if len(value) < min_length:
        raise RuntimeError(f"{name} must be at least {min_length} characters in production")
    return value


if APP_ENV == "production":
    SECRET_KEY = _production_secret("FINGUARD_SECRET", 32)
    ANALYST_PASSWORD = _production_secret("FINGUARD_ANALYST_PASSWORD", 12)
    ADMIN_PASSWORD = _production_secret("FINGUARD_ADMIN_PASSWORD", 12)
else:
    SECRET_KEY = os.getenv("FINGUARD_SECRET", "dev-only-change-me-please-use-32+chars!")
    ANALYST_PASSWORD = os.getenv("FINGUARD_ANALYST_PASSWORD", "analyst123")
    ADMIN_PASSWORD = os.getenv("FINGUARD_ADMIN_PASSWORD", "admin123")

TOKEN_MINUTES = int(os.getenv("FINGUARD_TOKEN_MINUTES", "480"))
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "FINGUARD_CORS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]
