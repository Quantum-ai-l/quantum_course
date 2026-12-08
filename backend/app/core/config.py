from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Настройки только из переменных окружения (см. .env.example)."""

    model_config = SettingsConfigDict(extra="ignore")

    database_url: str
    redis_url: str

    s3_endpoint: str
    s3_access_key: str
    s3_secret_key: str
    s3_bucket: str = "quantum"

    # проверка JWT Better Auth (ТЗ бэкенда, раздел 4.3)
    auth_jwks_url: str = "http://frontend:3000/api/auth/jwks"
    auth_issuer: str = "http://localhost:3000"
    auth_audience: str = "http://localhost:3000"
    cors_origins: str = "http://localhost:3000"

    smtp_host: str = "mailpit"
    smtp_port: int = 1025
    mail_from: str = "no-reply@digitalem.kz"

    sim_max_qubits: int = Field(default=10, ge=1)
    sim_max_shots: int = Field(default=8192, ge=1)
    sim_max_gates: int = Field(default=300, ge=1)
    sim_timeout_sec: int = Field(default=10, ge=1)
    # синхронный режим и гость: до 5 кубитов; лимиты запросов в минуту (ТЗ бэкенда, 6.3 п. 7)
    sim_sync_max_qubits: int = Field(default=5, ge=1)
    sim_rate_guest: int = Field(default=30, ge=1)
    sim_rate_user: int = Field(default=60, ge=1)

    app_env: str = "local"
    app_base_url: str = "http://localhost:3000"
    default_locale: str = "ru"

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_local(self) -> bool:
        return self.app_env in {"local", "test"}


@lru_cache
def get_settings() -> Settings:
    return Settings()
