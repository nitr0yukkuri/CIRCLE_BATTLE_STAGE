# バックエンドを Cloudflare Workers に移行する

FastAPI の URL とレスポンス形式は共通です。Vercel に置いた Next.js は、公開前の確認が済んだ時点で新しい API URL に接続します。Supabase の Auth、データベース、Storage は既存プロジェクトを使います。

## Cloudflare の準備

1. Workers のプランが Free であることを確認します。
2. 既存の Supabase プロジェクトにリポジトリのマイグレーションが適用済みであることを確認します。Hyperdrive 用の専用ログインを作ります。管理者ロールで次を実行し、パスワードはデータベース管理者が `psql` の `\password spark_cloudflare_api` などで設定してください。

   ```sql
   CREATE ROLE spark_cloudflare_api LOGIN NOINHERIT NOBYPASSRLS;
   GRANT spark_api_anon, spark_api_authenticated, service_role
     TO spark_cloudflare_api WITH INHERIT FALSE, SET TRUE;
   ```

3. Cloudflare Dashboard の Hyperdrive でこのログインを使い、Supabase の **Direct connection** に接続します。**クエリキャッシュを無効**にします。ログイン利用者ごとのDB権限と書き込み直後の表示に関わる設定です。作成した Hyperdrive ID を `SPARK_HYPERDRIVE_ID` に設定します。
4. 公開する Worker に必要な接続設定を登録します。値は Cloudflare Dashboard または自分のターミナルから入力します。

| 設定 | 用途 |
| --- | --- |
| `SUPABASE_URL` | 同じ Supabase プロジェクトの HTTPS URL |
| `SUPABASE_SERVICE_ROLE_KEY` | 非公開画像・仕様書の Storage 操作用。Worker の Secret として登録 |
| `SUPABASE_JWT_SECRET` | HS256 の旧式署名を使う場合のみ。非対称鍵なら Supabase の公開 JWKS を使う |
| `CORS_ORIGINS` | 公開フロントのオリジン。初期値は `https://circle-battle-stage.vercel.app` |
| `GEMINI_API_KEY`、`OPENAI_API_KEY` | AIを使う場合のみ。未設定時はテンプレート回答・キーワード検索 |
| `VAPID_PUBLIC_KEY`、`VAPID_PRIVATE_KEY`、`VAPID_SUBJECT` | Web Pushを使う場合のみ。通知一覧はキーなしでも動作 |

## ビルドと公開

Windows、Linux、WSL で Node.js 22.19 以上、`uv`、Python 3.13 を用意し、リポジトリルートから実行します。Windows では `UV_PYTHON=3.13` を指定してください。Wrangler の認証には `wrangler login` を使います。

公開先の名前と Supabase URL は環境変数で指定できます。これらの値は公開設定として Worker に登録されます。

```sh
export SPARK_WORKER_NAME=your-spark-api
export SPARK_SUPABASE_URL=https://your-project-ref.supabase.co
export SPARK_HYPERDRIVE_ID=your_hyperdrive_id
```

PowerShell では `$env:SPARK_WORKER_NAME`、`$env:SPARK_SUPABASE_URL`、`$env:SPARK_HYPERDRIVE_ID` に代入します。API キーはこれらの環境変数や Git に含めず、Cloudflare の Worker Secrets に登録します。

```sh
node scripts/cloudflare-api.mjs dry-run
node scripts/cloudflare-api.mjs deploy
```

スクリプトは `backend/.wrangler/api` にWorkers用のソースを準備します。ローカル/Docker向けの `requirements.txt` や秘密の入った環境ファイルは含まれません。デプロイ時には有効な Hyperdrive ID が必要です。

依存関係は Vercel 用の `backend/pyproject.toml` と `backend/uv.lock`、Workers 用の `backend/cloudflare/pyproject.toml` と `backend/cloudflare/uv.lock` で管理します。Workers の準備時には後者を使用します。変更時は該当ディレクトリで `uv lock` を実行し、両方の起動テストを確認してください。

公開した `workers.dev` のURLで `/health`、ゲストのアイデア一覧、学生アカウントでの投稿と取得、別アカウントから非公開チームを参照できないこと、通知、仕様書PDFを確認します。確認後、Vercelフロントの `NEXT_PUBLIC_API_URL` をWorkerのURLに設定し、フロントを再ビルドします。問題時は旧API URLで再ビルドすると接続先を戻せます。

## 無料枠での動作

- 通知は毎分のCronで処理します。従来の常駐処理と比べ、通知まで時間がかかる場合があります。
- PDFは Cloudflare Browser Run の1セッションで共通・フロント・バックの各資料を作ります。無料枠の時間またはセッション開始の上限に達した場合はPDFのリクエストが429になります。ブラウザーを起動する機能のクラウド検証にはCloudflare側のアカウントが必要です。
- WorkersとHyperdriveにも無料枠の上限があります。想定人数でログイン、投稿、検索、PDF出力を実測してから公開先を切り替えます。
- Cloudflare側の初期設定ではGeminiのみを使用します。無料枠で使えるGeminiプロジェクトのキーを設定してください。未設定時はテンプレート回答に切り替わります。OpenAI APIは利用料金が発生し得るため、必要な場合だけ `AI_PROVIDER_ORDER=gemini,openai` とキーを明示的に設定します。

公式資料: [Python Workers と Hyperdrive](https://developers.cloudflare.com/hyperdrive/examples/python-workers/)、[Supabase 接続](https://developers.cloudflare.com/hyperdrive/examples/connect-to-postgres/postgres-database-providers/supabase/)、[Browser Run無料枠](https://developers.cloudflare.com/browser-run/pricing/)、[Workersの制限](https://developers.cloudflare.com/workers/platform/limits/)。
