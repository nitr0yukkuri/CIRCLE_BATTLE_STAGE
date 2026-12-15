import httpx

from app.core.runtime import worker_env


def request_http(
    method: str,
    url: str,
    *,
    headers: dict | None = None,
    json: dict | None = None,
    content: bytes | None = None,
    timeout: float = 10,
) -> httpx.Response:
    if worker_env() is None:
        return httpx.request(method, url, headers=headers, json=json, content=content, timeout=timeout)

    from js import AbortSignal
    from pyodide.ffi import run_sync
    from pyodide.http import pyfetch

    request = httpx.Request(method, url, headers=headers, json=json, content=content)
    options = {
        "method": method,
        "headers": {
            name: value for name, value in request.headers.items()
            if name not in ("host", "content-length")
        },
        "redirect": "manual",
        "signal": AbortSignal.timeout(round(timeout * 1000)),
    }
    if request.content:
        options["body"] = request.content

    async def fetch():
        response = await pyfetch(str(request.url), **options)
        if 300 <= response.status < 400:
            raise httpx.RequestError("Worker HTTP redirects are disabled", request=request)
        return httpx.Response(
            response.status,
            headers=response.headers,
            content=await response.bytes(),
            request=request,
        )

    try:
        return run_sync(fetch())
    except Exception as exc:
        # The browser error can contain private URL components or headers.
        raise httpx.ConnectError("Worker HTTP request failed", request=request) from exc
