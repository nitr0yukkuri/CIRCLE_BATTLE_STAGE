# 開発・技術ガイド

Wakuのローカル起動、認証、AI、API・DBの開発情報です。作品の目的と機能の概要はリポジトリルートの [README](../README.md) を参照してください。

## ローカル開発

必要なもの:

- Node.js 20.9 以上、npm 10 以上
- Docker Desktop
- Python 3.12（API を Docker 外で実行する場合）

初回の起動手順:

1. Docker Desktop を起動します。
2. リポジトリのルートで `npm ci` を実行します。
3. `npm run supabase:start` でローカル Supabase とマイグレーションを起動します。
4. `npm run env:local` でルートの `.env` と `frontend/.env.local` を作成します。既存ファイルは上書きされません。
5. `npm run api:up` で FastAPI を起動します。
6. 別のターミナルで `npm run dev` を実行し、[http://localhost:3000](http://localhost:3000) を開きます。

API のヘルスチェックは [http://localhost:8000/health](http://localhost:8000/health)、開発用 OpenAPI は [http://localhost:8000/docs](http://localhost:8000/docs) です。停止する場合は `npm run api:down` と `npm run supabase:stop` を実行します。

`npm run env:local` はローカル Supabase から取得した JWT secret、DB URL、公開キー、service role key を Git 管理外のファイルに保存します。service role key は API 用の `.env` にだけ置き、`NEXT_PUBLIC_*` 変数には設定しないでください。

ローカルでMicrosoftログインを使う場合は、`.env` に `SUPABASE_AUTH_EXTERNAL_AZURE_CLIENT_ID` と `SUPABASE_AUTH_EXTERNAL_AZURE_SECRET` を設定します。テナントURLは必要な場合だけ設定します。EntraとSupabaseの設定、callbackの違い、実際の利用者範囲は [Microsoft認証の説明](microsoft-auth.md) を参照してください。

ログイン済みの画面やAPIをローカルで試す場合は、ログイン画面の「ローカルテストログイン」を使えます。ローカルSupabaseに `@ecc.ac.jp` のテストユーザーを作成します。メール確認を無効にしたローカル環境だけに表示され、実在のMicrosoftアカウントや学校の認証設定は使いません。

ローカルAPIではSupabaseへのDocker内部接続先とJWTのissuerを分けます。`.env` の `SUPABASE_URL` は `http://host.docker.internal:54321`、`SUPABASE_AUTH_ISSUER` は `http://localhost:54321/auth/v1` にします。

## API・データベース

## バックエンドの主な機能

- アイデアの下書き・公開・編集履歴・削除、タグ、任意の画像アップロード
- いいね、保存、改善提案、提案への返信・いいね・採用
- 参加申請、招待と取り消し、チーム編成・管理、追加募集
- チームチャット、決定事項、スキル、必要な役割、技術選定
- 通知設定、Web Push、キーワード検索、行動履歴を使った推薦
- 最終要約、メンバーの退出、承認付き仕様書と3種類のPDF出力
- ブロック、通報、問い合わせ、規約同意

FastAPI は各リクエストのJWT claimをトランザクション内に設定し、`spark_api_anon` または `spark_api_authenticated` ロールへ切り替えてSQLを実行します。これらのAPI専用ロールはRLSを迂回しません。`DATABASE_URL` はこれらのロールと、通知・AI利用量のサーバー専用処理に使う `service_role` へ `SET ROLE` できる接続である必要があります。ローカルSupabaseでは通常 `postgres` 接続を使います。

通常のアイデア・チーム操作はユーザー単位のRLSで制限します。主なAPIルートは `/api/ideas`、`/api/ideas/search`、`/api/me`、`/api/teams`、`/api/me/notifications`、`/api/teams/{team_id}/final-summary`、`/api/specifications` です。入出力の詳細は起動後の `/docs` を参照してください。

DB変更は `supabase/migrations/` に追加します。チーム、会話、通知、AI、仕様書、通報、ブロックなどのテーブルは `20261214000000_backend_features.sql` で追加され、API専用RLSロールは `20261214140000_api_rls_roles.sql` と `20261214150000_grant_api_roles_to_postgres.sql` で設定されます。RLS回帰テストは `npm run test:idea-rls` で実行します。

Supabase Storage の画像・PDFバケットは非公開です。閲覧前にAPIが権限を確認し、短時間の署名URLを発行します。

## AIの動作・データ・費用

AIは、参加中のアイデア投稿者がチーム画面で最終要約の作成・更新を選び、外部送信を確認したときに使われます。決定事項の記録や検索ではAIを呼びません。要約は保存され、再表示では再生成しません。生成には決定事項を優先し、直近40件までの会話を入力上限内で使います。更新に失敗した場合は前の要約を保持します。

Gemini 3.5 Flash Lite を優先し、利用できない場合は Groq の `openai/gpt-oss-20b` に切り替えます。両方利用できない場合はエラーになります。切り替え時には1回のリクエストで両方のプロバイダーにデータが送られる場合があります。アプリ内の最終要約には日次回数制限がありません。`AI_DAILY_LIMIT` は埋め込みAPIの日次制限に使われます。画像生成は実装していません。

ローカルでは `.env.example` を参照してキーを設定します。

```ini
GEMINI_API_KEY=
GROQ_API_KEY=
AI_PROVIDER_ORDER=gemini,groq
GEMINI_MODEL=gemini/gemini-3.5-flash-lite
GROQ_MODEL=openai/gpt-oss-20b
AI_DAILY_LIMIT=5
```

CloudflareではAPI WorkerのSecretsに `GEMINI_API_KEY` と `GROQ_API_KEY` を登録します。モデル名と順序は `backend/wrangler.jsonc` に設定済みです。キーはGitやフロントエンドに置かないでください。各サービスの無料枠や課金状態はアプリから判定できないため、利用枠と費用を確認してからキーを設定してください。

## 開発時の注意

- `.env`、APIキー、DB接続情報、service role key、VAPID秘密鍵はGitに追加しないでください。
- 新しいDBマイグレーションを本番へ適用してからAPIとフロントをデプロイしてください。
- グループのリーダーが退出するときは後任を選びます。最後の1人が退出するとグループを終了し、アイデアをアーカイブします。

GitHub ActionsによるテストとCloudflare Workersへの公開手順は [Cloudflare CI/CD](cloudflare-cicd.md) を参照してください。
