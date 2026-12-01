"""Several reads in one call.

"All clients" shows every client's data together. Instead of the browser calling the API once per client, it sends the
addresses here once. Each is run through this same application with the caller's own sign-in, so authentication, the
tenant guard and every module's access rules apply to each one exactly as if it had been called directly.
"""

import asyncio
from urllib.parse import unquote

import httpx
from fastapi import APIRouter, Request
from pydantic import BaseModel, Field, field_validator

from src.core.config import settings
from src.modules.auth.dependencies import CurrentUserDep

router = APIRouter(tags=["Batch"])

MAX_REQUESTS = 100
AT_ONCE = 6
# Only a client's own data and the banners: the addresses "All clients" reads.
ALLOWED = ("/tenants/", "/banners?", "/banners")


class BatchItem(BaseModel):
    path: str = Field(max_length=2000)

    @field_validator("path")
    @classmethod
    def only_reads_of_client_data(cls, value: str) -> str:
        route = unquote(value.split("?", 1)[0])
        if not value.startswith(ALLOWED) or ".." in route or "\\" in route or "#" in value:
            raise ValueError("This address cannot be read in a batch.")
        return value


class BatchRequest(BaseModel):
    requests: list[BatchItem] = Field(min_length=1, max_length=MAX_REQUESTS)


class BatchResult(BaseModel):
    status: int
    body: object = None


class BatchResponse(BaseModel):
    results: list[BatchResult]


@router.post("/batch", response_model=BatchResponse)
async def batch_read(payload: BatchRequest, request: Request, actor: CurrentUserDep) -> BatchResponse:
    """Run each address as a GET and return the answers in the same order. One failing does not fail the others."""
    _ = actor  # an unsigned caller is refused before anything is run
    headers = {name: request.headers[name] for name in ("authorization", "cookie") if name in request.headers}
    transport = httpx.ASGITransport(app=request.app, raise_app_exceptions=False)
    base_url = f"{request.url.scheme}://{request.url.netloc}{settings.API_V1_STR}"
    gate = asyncio.Semaphore(AT_ONCE)

    async with httpx.AsyncClient(transport=transport, base_url=base_url, headers=headers) as client:
        async def read(item: BatchItem) -> BatchResult:
            async with gate:
                response = await client.get(item.path)
            try:
                body = response.json()
            except ValueError:
                body = None
            return BatchResult(status=response.status_code, body=body)

        return BatchResponse(results=await asyncio.gather(*(read(item) for item in payload.requests)))
