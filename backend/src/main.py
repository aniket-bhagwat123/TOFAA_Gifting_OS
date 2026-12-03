import asyncio
import json
from collections.abc import Awaitable, Callable
from contextlib import asynccontextmanager
import logging
import os
from typing import AsyncGenerator
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.concurrency import run_in_threadpool
from postgrest.exceptions import APIError as PostgrestAPIError
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException as StarletteHTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response

from src.api.router import api_router
from src.core import activity, audit, telemetry
from src.core.config import settings
from src.core.ttl_cache import lookups
from src.modules import crm_clients_notice
from src.modules.connection import service as connection

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    # Startup actions: catch the People mirror up with the CRM (in the background; tests never call out)
    if not os.environ.get("PYTEST_CURRENT_TEST"):
        from src.modules import email_notifications
        from src.modules.crm_people.sync import people_mirror

        connection.start()  # saved API key and address, before anything that calls the CRM
        people_mirror.catch_up_in_background()
        stop = people_mirror.start_periodic(settings.CRM_SYNC_INTERVAL_SECONDS)
        email_notifications.start()
        yield
        stop.set()  # Shutdown actions
    else:
        yield


app = FastAPI(
    title=settings.PROJECT_NAME,
    # The API map is not published in production.
    openapi_url=None if settings.is_production else f"{settings.API_V1_STR}/openapi.json",
    docs_url=None if settings.is_production else f"{settings.API_V1_STR}/docs",
    redoc_url=None if settings.is_production else f"{settings.API_V1_STR}/redoc",
    lifespan=lifespan,
)


MAX_FACT_BODY_BYTES = 64 * 1024


async def _read_facts(response: Response) -> tuple[Response, dict]:
    """The few facts (names, amounts) a small JSON success response holds, for the activity feed.

    The body is read once and an identical response is returned, so the client sees no difference.
    """
    length = response.headers.get("content-length", "")
    if "application/json" not in response.headers.get("content-type", "") or not length.isdigit() or int(length) > MAX_FACT_BODY_BYTES:
        return response, {}
    body = b"".join([chunk async for chunk in response.body_iterator])  # type: ignore[attr-defined]
    rebuilt = Response(content=body, status_code=response.status_code, media_type=response.media_type, background=getattr(response, "background", None))
    rebuilt.raw_headers = list(response.raw_headers)
    try:
        return rebuilt, activity.pick_details(json.loads(body))
    except ValueError:
        return rebuilt, {}


@app.middleware("http")
async def request_pipeline(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
    """One middleware for everything per-request: timing, audit trail, cache refresh, security headers."""
    if not os.environ.get("PYTEST_CURRENT_TEST"):
        await run_in_threadpool(connection.refresh_if_stale)  # the saved CRM key and address
    context = audit.begin()
    stats = telemetry.begin()
    response = await call_next(request)
    # A batch is sent as POST only to carry its list of addresses: it reads, so it is not a change.
    is_write = request.method in audit.WRITE_METHODS and response.status_code < 400 and request.url.path != f"{settings.API_V1_STR}/batch"
    if is_write:
        # A change may alter who a user is or which clients they reach: forget what was remembered.
        lookups.clear()
        if crm_clients_notice.is_client_change(request.method, request.url.path, response.status_code):
            crm_clients_notice.notify()
        if context:
            route = getattr(request.scope.get("route"), "path", "")
            # Fire and forget: the change already committed, and a slow audit insert must not delay the reply.
            response, facts = await _read_facts(response)
            facts.update(audit.path_details(request.path_params))
            asyncio.get_running_loop().run_in_executor(
                None, audit.write, request.method, route, response.status_code, context, audit.entity_id_of(request.path_params), facts
            )
    calls, db_ms, total_ms = telemetry.summarize(stats)
    response.headers["Server-Timing"] = f'db;desc="{calls} calls";dur={db_ms:.0f}, total;dur={total_ms:.0f}'
    if total_ms > 300 or calls > 6:
        logger.info("request_timing %s %s status=%s total_ms=%.0f db_calls=%d db_ms=%.0f", request.method, request.url.path, response.status_code, total_ms, calls, db_ms)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["Cache-Control"] = "no-store"
    if settings.is_production:
        # Browsers must only ever reach this API over TLS.
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return response


@app.exception_handler(StarletteHTTPException)
async def api_http_error(request: Request, exc: StarletteHTTPException) -> JSONResponse:
    """Return API errors using the same data/message envelope as successes."""
    message = exc.detail if isinstance(exc.detail, str) else "Request could not be completed."
    return JSONResponse(
        status_code=exc.status_code,
        content={"data": jsonable_encoder(getattr(exc, "data", None) or {}), "message": message},
        headers=exc.headers,
    )


@app.exception_handler(RequestValidationError)
async def api_validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    """Keep validation failures in the standard API envelope with field errors."""
    # Field names and messages only (never the values), so a 422 in the log says what was wrong.
    logger.warning("validation_failed method=%s path=%s errors=%s", request.method, request.url.path, [(".".join(str(p) for p in e.get("loc", ())), e.get("msg")) for e in exc.errors()])
    return JSONResponse(
        status_code=422,
        content=jsonable_encoder(
            {"data": {"errors": exc.errors()}, "message": "Request validation failed."}
        ),
    )


# A database that has not had the latest migrations rejects new values or columns. Say so plainly (as a normal, readable error)
# instead of a generic 500, so a deployment with an older database is easy to spot.
_SCHEMA_ERRORS = {"42703", "42P01", "PGRST204", "PGRST205", "23514"}


@app.exception_handler(PostgrestAPIError)
async def database_schema_error(request: Request, exc: PostgrestAPIError) -> JSONResponse:
    if (exc.code or "") not in _SCHEMA_ERRORS:
        return await log_unhandled_exception(request, exc)
    logger.error("Database schema mismatch code=%s message=%s path=%s", exc.code, exc.message, request.url.path)
    return JSONResponse(
        status_code=503,
        content={"data": {}, "message": f"The database is missing a recent update ({exc.code}). Apply the latest migrations to this database, then retry."},
    )


@app.exception_handler(Exception)
async def log_unhandled_exception(request: Request, exc: Exception) -> JSONResponse:
    """Log the full server-side traceback for errors escaping any module."""
    request_id = str(uuid4())
    logger.error(
        "Unhandled API exception request_id=%s method=%s path=%s",
        request_id,
        request.method,
        request.url.path,
        exc_info=(type(exc), exc, exc.__traceback__),
    )
    headers = {"X-Request-Id": request_id}
    # An error that escapes every handler is answered outside the CORS middleware, so without these headers the browser hides the
    # reply and the app only sees "Network Error". Allowed origins get the headers so the real status (500) and the request id show.
    origin = request.headers.get("origin")
    if origin and origin in settings.BACKEND_CORS_ORIGINS:
        headers.update({"Access-Control-Allow-Origin": origin, "Access-Control-Allow-Credentials": "true", "Vary": "Origin", "Access-Control-Expose-Headers": "X-Request-Id"})
    return JSONResponse(
        status_code=500,
        content={"data": {}, "message": f"Internal Server Error (ref {request_id[:8]})"},
        headers=headers,
    )


# Configure CORS Middleware
if settings.BACKEND_CORS_ORIGINS:
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.BACKEND_CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )


@app.get("/health", tags=["Health"], summary="System health check")
async def health_check() -> dict[str, str]:
    return {
        "status": "healthy",
        "service": settings.PROJECT_NAME,
        "environment": settings.ENVIRONMENT,
    }


@app.get("/health/live", tags=["Health"], include_in_schema=False)
async def liveness_check() -> dict[str, str]:
    """Report that the process is accepting requests."""
    return {"status": "alive"}


@app.get("/health/ready", tags=["Health"], include_in_schema=False)
async def readiness_check() -> dict[str, str]:
    """Report application readiness without exposing infrastructure details."""
    return {"status": "ready"}


# Include V1 API Router
app.include_router(api_router, prefix=settings.API_V1_STR)
