# Waku の Cloudflare 配置

フロントは OpenNext を使い `waku-frontend` Worker に配置します。API は `spark-api-yrlq` Worker を使用します。Supabase は認証とデータ保存に引き続き利用します。

Linux または Cloudflare Workers Builds でビルドします。ルートディレクトリはリポジトリのルートです。

| 設定 | 値 |
| --- | --- |
| Build command | `npm --workspace frontend run build:cloudflare` |
| Deploy command | `npm --workspace frontend run publish:cloudflare` |
| Node.js | `24.14.1` |
| `NEXT_PUBLIC_API_URL` | API Worker の HTTPS URL |
| `NEXT_PUBLIC_SUPABASE_URL` | 対象の Supabase プロジェクト URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | 同じプロジェクトの publishable または legacy anon キー |

公開変数は Workers Builds の Build variables に設定します。秘密鍵や service role キーは設定しません。

Supabase Auth の Redirect URLs に `https://waku-frontend.kakeru-181115.workers.dev/auth/callback` を追加します。Azure のリダイレクト URI は Supabase の `/auth/v1/callback` を使います。API の `CORS_ORIGINS` には新旧フロントのオリジンを含めます。

CLI で実行する場合は、公開変数を設定してから `npm ci`、`npm --workspace frontend run build:cloudflare`、`npm --workspace frontend run publish:cloudflare` を順に実行します。公開後にホーム、検索、ログイン、投稿を確認します。
