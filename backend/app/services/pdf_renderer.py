import base64
import json
import logging

from fastapi import HTTPException

from app.core.runtime import worker_env


logger = logging.getLogger("spark.pdf")


def render_pdfs(documents: dict[str, str]) -> dict[str, bytes]:
    env = worker_env()
    if env is None:
        return _render_with_chromium(documents)
    browser = getattr(env, "BROWSER", None)
    if browser is None:
        raise HTTPException(status_code=503, detail="PDF rendering is not configured")

    from pyodide.ffi import run_sync

    return run_sync(_render_with_browser_run(browser, documents))


def _render_with_chromium(documents: dict[str, str]) -> dict[str, bytes]:
    try:
        from playwright.sync_api import Error, sync_playwright
    except ImportError as exc:
        raise HTTPException(status_code=503, detail="Playwright is not installed") from exc

    try:
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch()
            try:
                page = browser.new_page()
                return _render_on_page(page, documents)
            finally:
                browser.close()
    except Error as exc:
        raise HTTPException(status_code=503, detail="PDF rendering is unavailable; install the Playwright Chromium browser") from exc


def _render_on_page(page, documents: dict[str, str]) -> dict[str, bytes]:
    pdfs = {}
    for name, html in documents.items():
        page.set_content(html, wait_until="load")
        pdfs[name] = page.pdf(format="A4", print_background=True, prefer_css_page_size=True)
    return pdfs


async def _render_with_browser_run(browser, documents: dict[str, str]) -> dict[str, bytes]:
    from js import Object
    from pyodide.ffi import to_js

    # Use a single session for all three variants. Browser Run limits how often
    # free accounts can start a new session. Template values are escaped HTML
    # and passed to the script as a JSON string literal.
    source = """
    async ({ page }) => {
      const documents = JSON.parse(DOCUMENTS);
      await page.route("**/*", route => route.abort());
      const pdfs = {};
      for (const [name, html] of Object.entries(documents)) {
        await page.setContent(html, { waitUntil: "load" });
        await page.evaluate(async () => { await document.fonts.ready; });
        const bytes = await page.pdf({
          format: "A4", printBackground: true, preferCSSPageSize: true
        });
        const chunks = [];
        for (let i = 0; i < bytes.length; i += 8192) {
          chunks.push(String.fromCharCode(...bytes.subarray(i, i + 8192)));
        }
        pdfs[name] = btoa(chunks.join(""));
      }
      return pdfs;
    }
    """.replace("DOCUMENTS", json.dumps(json.dumps(documents)))

    session_id = None
    try:
        options = to_js({"library": "playwright", "timeout": 25000}, dict_converter=Object.fromEntries)
        response = await browser.script(source, options)
        session_id = response.headers.get("cf-browser-session-id")
        if response.status == 429:
            retry_after = response.headers.get("retry-after")
            headers = {"Retry-After": retry_after} if retry_after else None
            raise HTTPException(status_code=429, detail="PDF rendering quota is temporarily exhausted", headers=headers)
        if not response.ok:
            raise HTTPException(status_code=503, detail="PDF rendering is unavailable")
        data = (await response.json()).to_py()
        result = data["result"]
        pdfs = {name: base64.b64decode(result[name], validate=True) for name in documents}
        if not all(pdf.startswith(b"%PDF-") for pdf in pdfs.values()):
            raise ValueError("Invalid PDF data")
        return pdfs
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=503, detail="PDF rendering is unavailable") from exc
    finally:
        if session_id:
            try:
                await browser.closeSession(session_id)
            except Exception:
                logger.warning("Could not close the Browser Run session")
