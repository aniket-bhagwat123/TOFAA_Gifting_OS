"""Parallel calls inside parallel calls share one pool; that must never freeze the server."""
import threading
from concurrent.futures import ThreadPoolExecutor

import pytest

from src.core import concurrency


@pytest.fixture
def small_pool(monkeypatch):
    pool = ThreadPoolExecutor(max_workers=2)
    monkeypatch.setattr(concurrency, "_pool", pool)
    yield
    pool.shutdown(wait=False, cancel_futures=True)


def test_nested_calls_finish_when_every_worker_is_busy(small_pool):
    def inner(n):
        return concurrency.run_parallel(lambda: n, lambda: n + 1)

    found: list = []
    run = threading.Thread(daemon=True, target=lambda: found.append(
        concurrency.run_parallel(*[lambda n=n: inner(n) for n in range(6)])))
    run.start()
    run.join(timeout=5)
    assert found == [[[n, n + 1] for n in range(6)]], "run_parallel froze"


def test_an_error_is_raised(small_pool):
    with pytest.raises(ZeroDivisionError):
        concurrency.run_parallel(lambda: 1, lambda: 1 / 0)
