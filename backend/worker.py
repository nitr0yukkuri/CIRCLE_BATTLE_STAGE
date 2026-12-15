from functools import lru_cache
from time import monotonic

from workers import WorkerEntrypoint, asgi

from app.application import create_app
from app.core.config import Settings, use_settings
from app.core.database import worker_connections
from app.core.runtime import use_worker_env
from app.services.outbox import process_outbox_batch


def _settings_from_bindings(env) -> Settings:
    values = {"app_env": "production"}
    for field in Settings.model_fields:
        if field == "database_url":
            continue
        value = getattr(env, field.upper(), None)
        if value is not None and value != "":
            values[field] = value
    return Settings(_env_file=None, **values)


@lru_cache(maxsize=4)
def _application(name: str, origins: str, mode: str):
    # Reuse the route table without caching credentials or DB bindings.
    return create_app(Settings(_env_file=None, app_name=name, cors_origins=origins, app_env=mode), serverless=True)


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        settings = _settings_from_bindings(self.env)
        app = _application(settings.app_name, settings.cors_origins, settings.app_env)
        with use_settings(settings), use_worker_env(self.env):
            return await asgi.fetch(app, request, self.env)

    async def scheduled(self, controller, env, ctx):
        settings = _settings_from_bindings(self.env)
        with use_settings(settings), use_worker_env(self.env):
            source = worker_connections()
            if source is None:
                raise RuntimeError("The Hyperdrive binding is missing")
            count = 0
            deadline = monotonic() + 45
            for _ in range(4):
                processed = process_outbox_batch(source, batch_size=5)
                count += processed
                if processed < 5 or monotonic() >= deadline:
                    break
            print(f"Notification outbox processed {count} events")
