import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cli = resolve(projectRoot, "node_modules", "supabase", "dist", "supabase.js");
const rootEnvPath = resolve(projectRoot, ".env");
const frontendEnvPath = resolve(projectRoot, "frontend", ".env.local");

if (existsSync(rootEnvPath) || existsSync(frontendEnvPath)) {
  console.error("既存の .env または frontend/.env.local があるため、上書きせず終了します。");
  process.exit(1);
}

const status = spawnSync(process.execPath, [cli, "status", "--output", "env"], {
  cwd: projectRoot,
  env: {
    ...process.env,
    SUPABASE_HOME: resolve(projectRoot, ".supabase-cli-home"),
  },
  encoding: "utf8",
});

if (status.error || status.status !== 0) {
  console.error(status.stderr || status.error?.message || "ローカル Supabase の状態を取得できませんでした。");
  process.exit(status.status ?? 1);
}

const values = Object.fromEntries(
  status.stdout
    .split(/\r?\n/)
    .map((line) => {
      const separator = line.indexOf("=");
      return separator < 0 ? null : [line.slice(0, separator), line.slice(separator + 1)];
    })
    .filter(Boolean),
);

for (const key of ["API_URL", "ANON_KEY", "SERVICE_ROLE_KEY", "DB_URL"]) {
  if (!values[key]) {
    console.error(`Supabase status did not include ${key}; no environment files were written.`);
    process.exit(1);
  }
}

const applyValues = (templatePath, replacements) => {
  let content = readFileSync(templatePath, "utf8");
  for (const [key, value] of Object.entries(replacements)) {
    const line = new RegExp(`^${key}=.*$`, "m");
    if (!line.test(content)) throw new Error(`${templatePath} is missing ${key}`);
    content = content.replace(line, `${key}=${value}`);
  }
  return content;
};

const rootEnv = applyValues(resolve(projectRoot, ".env.example"), {
  SUPABASE_URL: "http://host.docker.internal:54321",
  SUPABASE_ANON_KEY: values.ANON_KEY,
  SUPABASE_SERVICE_ROLE_KEY: values.SERVICE_ROLE_KEY,
  DATABASE_URL: values.DB_URL.replace("127.0.0.1", "host.docker.internal"),
  SUPABASE_JWT_SECRET: values.JWT_SECRET ?? "",
});
const frontendEnv = applyValues(resolve(projectRoot, "frontend", ".env.example"), {
  NEXT_PUBLIC_SUPABASE_URL: values.API_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: values.ANON_KEY,
});

writeFileSync(rootEnvPath, rootEnv, { encoding: "utf8", mode: 0o600, flag: "wx" });
writeFileSync(frontendEnvPath, frontendEnv, { encoding: "utf8", mode: 0o600, flag: "wx" });
console.log("ローカル接続用の .env と frontend/.env.local を作成しました。service role key は .env のみに保存しています。");
