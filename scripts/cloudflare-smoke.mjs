import { pathToFileURL } from "node:url";

function publicOrigin(value, name) {
  let url;
  try { url = new URL(value); } catch { throw new Error(`${name} must be an HTTPS URL.`); }
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw new Error(`${name} must be an HTTPS origin.`);
  }
  return url.origin;
}

export async function checkCloudflare(frontend, api, fetcher = fetch) {
  const web = publicOrigin(frontend, "WAKU_FRONTEND_URL");
  const backend = publicOrigin(api, "NEXT_PUBLIC_API_URL");
  async function request(url, options = {}) {
    const response = await fetcher(url, { ...options, signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`${new URL(url).pathname} returned HTTP ${response.status}.`);
    return response;
  }
  const page = await request(web);
  if (!page.headers.get("content-type")?.includes("text/html")) throw new Error("Frontend did not return HTML.");
  const health = await request(`${backend}/health`);
  if ((await health.json()).status !== "ok") throw new Error("API health is not ok.");
  const ideas = await request(`${backend}/api/ideas?limit=1&sort=new`, { headers: { Origin: web } });
  if (ideas.headers.get("access-control-allow-origin") !== web) throw new Error("API GET CORS origin is missing.");
  if (!Array.isArray((await ideas.json()).items)) throw new Error("API ideas response is invalid.");
  const preflight = await request(`${backend}/api/ideas`, {
    method: "OPTIONS",
    headers: { Origin: web, "Access-Control-Request-Method": "GET", "Access-Control-Request-Headers": "authorization" },
  });
  if (preflight.headers.get("access-control-allow-origin") !== web ||
      !preflight.headers.get("access-control-allow-methods")?.includes("GET")) {
    throw new Error("API CORS preflight is invalid.");
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const attempts = 6;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      await checkCloudflare(process.env.WAKU_FRONTEND_URL, process.env.NEXT_PUBLIC_API_URL);
      console.log("Waku frontend, API health, ideas and CORS checks passed.");
      break;
    } catch (error) {
      console.error(`Smoke check ${attempt}/${attempts}: ${error.message}`);
      if (attempt === attempts) process.exitCode = 1;
      else await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }
}
