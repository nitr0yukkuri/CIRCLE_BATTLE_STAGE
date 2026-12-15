from contextlib import contextmanager
from contextvars import ContextVar
from typing import Any


_worker_env: ContextVar[Any | None] = ContextVar("worker_env", default=None)


def worker_env() -> Any | None:
    return _worker_env.get()


@contextmanager
def use_worker_env(env: Any):
    token = _worker_env.set(env)
    try:
        yield
    finally:
        _worker_env.reset(token)
