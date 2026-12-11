import os
SECRET_KEY = os.getenv("FINGUARD_SECRET", "dev-only-change-me-please-use-32+chars!")
TOKEN_MINUTES = int(os.getenv("FINGUARD_TOKEN_MINUTES", "480"))
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "FINGUARD_CORS",
        "http://localhost:5173,http://127.0.0.1:5173",
    ).split(",")
    if origin.strip()
]
