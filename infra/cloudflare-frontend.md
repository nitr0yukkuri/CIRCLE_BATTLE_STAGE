# Waku の Cloudflare 配置

フロントは OpenNext を使い `waku-frontend` Worker に配置します。API は `spark-api-yrlq` Worker を使用します。Supabase は認証とデータ保存に引き続き利用します。

## Workers Builds

ルートディレクトリを使い、Linux build image と Node.js `24.14.1` を指定します。

| 設定 | 値 |
| --- | --- |
| Build command | `npm --workspace frontend run build:cloudflare` |
| Deploy command | `npm --workspace frontend run publish:cloudflare` |
| `NEXT_PUBLIC_API_URL` | API Worker の HTTPS URL |
| `NEXT_PUBLIC_SUPABASE_URL` | 対象の Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 同じプロジェクトの publishable または legacy anon key |

フロントの Build variables に設定するのは公開値だけです。Entra Client Secret、service role key、JWT secret、DB 接続情報は `NEXT_PUBLIC_*` やフロント Worker に設定しません。API の接続・署名検証に必要な値は API Worker 側で管理します。

## Microsoft / Supabase の戻り先

OAuth には別々の callback が2つあります。混同すると Entra の `redirect_uri_mismatch` またはログイン後の誤リダイレクトになります。

1. **Microsoft Entra アプリ登録**の Platform = Web に、Supabase Auth callback を登録します。例: `https://<PROJECT_REF>.supabase.co/auth/v1/callback`。これは Entra から Supabase に戻る URL です。
2. **Supabase Dashboard → Authentication → URL Configuration** の Site URL に `https://waku-frontend.kakeru-181115.workers.dev` を設定します。
3. 同じ Supabase URL Configuration の Redirect URLs に、フロント callback の `https://waku-frontend.kakeru-181115.workers.dev/auth/callback` を exact match で追加します。これは Supabase からアプリに戻る URL です。
4. **Supabase Dashboard → Authentication → Providers → Azure** で Azure provider を有効にし、Entra Client ID / Client Secret / 対象 tenant URL を設定します。ECC の directory に限定する場合は `https://login.microsoftonline.com/<ECC_TENANT_ID>` を候補にし、Entra の Supported account types と利用者の範囲を一致させます。

Microsoft Client Secret は Supabase Auth provider に登録します。Cloudflare のフロント環境変数には入れません。Entra secret の期限前更新も運用に含めてください。設定の詳細とローカル手順は [Microsoft Auth 設定](./microsoft-auth.md) を参照してください。

## API と CORS

API Worker の `CORS_ORIGINS` に、使用するフロントの origin を含めます。現在の Worker 設定には既存 Vercel origin と本番 Workers origin の両方があります。別の preview/custom domain を使う場合は必要な origin を追加してから操作確認します。

API の認証には実 Supabase Project と整合する issuer・audience・署名鍵の設定が必要です。バックエンドは `SUPABASE_JWT_SECRET` が設定されている場合 HS256、未設定の場合は Supabase JWKS を使います。詳しくは Microsoft Auth 設定の Cloudflare 節を参照します。

## Deploy と確認状態

CLI で実行する場合は、公開値を設定してから `npm ci`、`npm --workspace frontend run build:cloudflare`、`npm --workspace frontend run publish:cloudflare` を順に実行します。

確認済み: Workers フロントの表示、API `/health`、公開一覧 `/api/ideas`、CORS preflight。未確認: Microsoft OAuth、ECC user session の保持、認証付き投稿など。これらは Entra / Supabase provider と API secret 設定後に確認します。
## GitHub Actions CI/CD

`.github/workflows/cloudflare-frontend.yml` でフロントのCI/CDを行います。

- Pull Request: Node.js `24.14.1` で依存を復元し、TypeScriptチェックとCloudflare Worker buildを実行します。
- `main` へのpush: 同じチェックが成功した後、`waku-frontend` Workerへ自動deployします。
- 手動実行: Actions画面から起動できます。production deployは `main` を対象にします。
- Pull RequestではCloudflareへdeployしません。CloudflareのAPI tokenはproduction deploy stepだけに渡します。

### GitHub repository variables

Settings → Secrets and variables → Actions → Variables に公開値を登録します。

| Variable | 値 |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | `https://spark-api-yrlq.kakeru-181115.workers.dev` |
| `NEXT_PUBLIC_SUPABASE_URL` | 対象のSupabase Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 同プロジェクトの `sb_publishable_...` またはlegacy anon key |

`sb_publishable_...` はブラウザーで使う公開キーです。Supabase service role key、JWT signing secret、Entra Client Secret はここに入れません。

### GitHub Actions secrets

同じ画面の Secrets に登録します。

| Secret | 値 |
| --- | --- |
| `CLOUDFLARE_API_TOKEN` | 対象Accountに絞り、Workers Scripts Editなど必要最小限の権限を付けたtoken |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare Account ID |

Cloudflare API tokenはコード、issue、chat、workflow logに書かず、GitHub Actions secretだけで渡します。漏えいが疑われるtokenは失効させてから新しいtokenを登録します。

このworkflowはフロントWorkerをdeployします。API Workerの `backend/wrangler.jsonc` にはHyperdrive IDのplaceholderがあるため、実際のbinding IDと本番のAPI runtime secretsを設定し、APIのdeploy手順を別途確認してから自動化します。
