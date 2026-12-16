const errors = [];

for (const name of ["NEXT_PUBLIC_API_URL", "NEXT_PUBLIC_SUPABASE_URL"]) {
  try {
    const url = new URL(process.env[name] ?? "");
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash ||
        url.hostname === "localhost" || url.hostname.endsWith(".localhost")) {
      throw new Error("Expected a public HTTPS URL");
    }
  } catch {
    errors.push(`${name} に公開の HTTPS URL を設定してください。`);
  }
}

const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? "";
let isPublicKey = key.startsWith("sb_publishable_") && key.length > "sb_publishable_".length;
if (!isPublicKey) {
  try {
    const [, payload] = key.split(".");
    isPublicKey = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")).role === "anon";
  } catch {
    isPublicKey = false;
  }
}
if (!isPublicKey) errors.push("NEXT_PUBLIC_SUPABASE_ANON_KEY に Supabase の公開キーを設定してください。");
for (const error of errors) console.error(error);
if (errors.length) process.exitCode = 1;
