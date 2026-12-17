# Waku

ECCのメールアドレス（@ecc.ac.jp）で認証した利用者が、アイデアを投稿し、提案をやり取りし、チームを作るアプリです。教職員・ゲストを区別せず、@ecc.ac.jp で終わるアドレスを許可します。判定はログインコールバック、API、Supabase の RLS に適用します。

## 公開アプリ

[Wakuを開く（Cloudflare）](https://waku-frontend.kakeru-181115.workers.dev/)

## ローカル環境

必要なもの:

- Node.js 20.9 以上、npm 10 以上
- Docker Desktop
- Python 3.12（API を Docker 外で実行する場合）

初回の起動手順:

1. Docker Desktop を起動します。
2. リポジトリのルートで npm ci を実行します。
3. npm run supabase:start でローカル Supabase を起動します。未適用のマイグレーションも適用されます。
4. npm run env:local でルートの .env と frontend/.env.local を作成します。既存ファイルは上書きされません。
5. npm run api:up で FastAPI を起動します。
6. 別のターミナルで npm run dev を実行し、http://localhost:3000 を開きます。

API のヘルスチェックは http://localhost:8000/health、開発用 OpenAPI は http://localhost:8000/docs です。停止する場合は npm run api:down と npm run supabase:stop を実行します。

npm run env:local は、ローカル Supabase から取得した JWT secret、DB URL、公開キー、service role key を Git 管理外のファイルに保存します。service role key は API 用の .env にだけ置き、NEXT_PUBLIC_* 変数には設定しないでください。ローカルで Microsoft ログインを使うには、ルートの `.env` に `SUPABASE_AUTH_EXTERNAL_AZURE_CLIENT_ID` と `SUPABASE_AUTH_EXTERNAL_AZURE_SECRET` を設定します。ECC の単一テナントに限定する場合は任意の `SUPABASE_AUTH_EXTERNAL_AZURE_URL=https://login.microsoftonline.com/<tenant-id>` も設定します。空欄の場合 Supabase Auth は既定の `common` endpoint を使うため、Entra アプリ登録の Supported account types も確認してください。Entra アプリ登録の Web Redirect URI は Supabase Auth の `http://localhost:54321/auth/v1/callback` です。アプリへ戻る `http://localhost:3000/auth/callback` は Supabase Auth のローカル許可先で、Entra callback とは別です。設定後は `npm run supabase:stop` と `npm run supabase:start` で Auth を再起動します。秘密値は Git に追加しないでください。

ローカルで認証済み画面とAPIを試す場合は、ログイン画面の「ローカルテストログイン」を使えます。ローカルSupabaseに `@ecc.ac.jp` のテストユーザーを作成します。メール確認を無効にしたローカル環境でのみ表示され、実在のMicrosoftアカウントや学校の認証設定は使いません。

ローカルAPIでは、SupabaseへのDocker内部接続先とJWTの発行者URLを分けます。`.env` の `SUPABASE_URL` は `http://host.docker.internal:54321`、`SUPABASE_AUTH_ISSUER` は `http://localhost:54321/auth/v1` にしてください。

API は各リクエストのJWT claimをトランザクション内に設定し、`spark_api_anon` または `spark_api_authenticated` ロールへ切り替えてSQLを実行します。これらはRLSを迂回しないバックエンド専用ロールです。`DATABASE_URL` はそのロールと、通知・AI利用量のサーバー専用処理に使う `service_role` へ `SET ROLE` できるDB接続である必要があります（ローカルSupabaseでは通常 `postgres` 接続です）。アプリの通常のアイデア・チーム操作はユーザー単位のRLSで制限します。

## バックエンド

FastAPI は以下の領域を実装しています。

- ECC ドメインの JWT 認証、匿名プロフィール、本人の非公開プロフィール設定
- アイデアの下書き・公開・編集履歴・削除、タグ、任意の画像アップロード
- いいね、保存、改善提案、提案への返信・いいね・採用
- 参加申請、招待と取り消し、チーム編成・管理、追加募集
- チームチャット、決定事項、スキル、必要な役割、技術選定
- 通知、通知設定、Web Push の送信キュー
- キーワード検索、同意した場合の Gemini 意味検索、行動履歴を使う推薦
- テキストの AI 補助、Gemini から OpenAI への切り替え、テンプレートへのフォールバック
- チームで承認する仕様書と、同じ承認版から作る3種類のPDF
- ブロック、通報送信、問い合わせ、規約同意

今回の内部設計変更はバックエンド API と DB が中心です。フロントエンドには、ローカル開発でのみ使える認証ドメイン切替をコールバックに追加しています。PGlite上で認証ロールを使ったRLSと申請・承認・チーム・チャットのDBフローを確認できます。実Supabaseで2人のアカウントを使う画面操作確認は別途必要です。ローカル起動で公開・ホスティング環境は作成しません。

## AI の費用とデータ

AI は Gemini 3.5 Flash Lite を優先し、利用できない場合は OpenAI GPT-6 Luna に切り替えます。どちらも利用できない場合はテンプレート回答またはキーワード検索に戻ります。ユーザーごとの AI 呼び出し回数は既定で1日5回に制限されています。

API は接続先アカウントのクレジット・課金状態を判定できません。OpenAI API は従量課金になる場合があるため、利用可能な無料クレジットがある場合、または費用を確認した場合にだけ `OPENAI_API_KEY` を設定してください。Gemini もアカウントのプランにより無料枠や料金が異なります。アイデアの画像生成は実装していません。投稿画像は任意です。

投稿者が明示的に許可した場合にだけ、アイデア文を Gemini Embeddings に送って検索用ベクトルを作成します。検索時は /api/ideas/search?semantic=true が外部送信への同意を表します。チームの議論をAIに送るには、チーム全員の個別同意が必要です。意味検索が使えない場合はキーワード検索を続けます。

## API と DB

API の主なルートは /api/ideas、/api/ideas/search、/api/me、/api/teams、/api/me/notifications、/api/ai/assist、/api/specifications です。具体的な入力・出力形式は /docs の OpenAPI を参照してください。

新しい DB 変更は supabase/migrations/ に追加します。20261214000000_backend_features.sql がチーム、会話、通知、AI、仕様書、通報、ブロックを追加し、20261214140000_api_rls_roles.sql と 20261214150000_grant_api_roles_to_postgres.sql がAPI専用RLSロールとローカル接続ユーザーの切替権限を設定します。RLS回帰テストは `npm run test:idea-rls` で実行します。Supabase Storage の画像・PDF バケットは非公開で、閲覧前に API が権限を確認して短時間の署名URLを発行します。

.env、API キー、DB 接続情報、service role key、VAPID 秘密鍵は Git に追加しないでください。

## Cloudflare CI/CD

GitHub Actions のテスト、Cloudflare Workers への公開、初回設定と復旧手順は [Cloudflare CI/CD](infra/cloudflare-cicd.md) を参照してください。
