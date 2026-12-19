import assert from "node:assert/strict";
import test from "node:test";
import { checkCloudflare } from "./cloudflare-smoke.mjs";

const web = "https://waku.example.com";
const api = "https://api.example.com";

function responses({ badCors = false, badHealth = false } = {}) {
  return async (url, options = {}) => {
    if (url === web) return new Response("<html>Waku</html>", { headers: { "content-type": "text/html" } });
    if (url === `${api}/health`) return Response.json({ status: badHealth ? "error" : "ok" });
    assert.equal(options.headers.Origin, web);
    const headers = { "access-control-allow-origin": badCors ? "https://other.example.com" : web };
    if (options.method === "OPTIONS") {
      return new Response("OK", { headers: { ...headers, "access-control-allow-methods": "GET, POST" } });
    }
    assert.equal(url, `${api}/api/ideas?limit=1&sort=new`);
    return Response.json({ items: [] }, { headers });
  };
}

test("checks the frontend, health, public ideas and CORS", async () => {
  await checkCloudflare(web, api, responses());
});

test("fails on incorrect CORS or unhealthy API", async () => {
  await assert.rejects(checkCloudflare(web, api, responses({ badCors: true })), /CORS/);
  await assert.rejects(checkCloudflare(web, api, responses({ badHealth: true })), /health/);
});

test("rejects non-HTTPS URLs and URLs with credentials", async () => {
  await assert.rejects(checkCloudflare("http://example.com", api, responses()), /HTTPS/);
  await assert.rejects(checkCloudflare(web, "https://user:pass@example.com", responses()), /HTTPS/);
});
