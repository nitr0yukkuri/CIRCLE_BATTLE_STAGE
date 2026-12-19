# Waku

## 作品概要

Wakuは、ECCの学生がハッカソンやコンテストに挑戦する仲間を見つけるためのアイデアSNSです。技術力はあるけれど取り組むテーマが決まっていない人と、実現したいアイデアはあるけれど一緒に作る仲間がいない人が、得意分野や関心をきっかけにつながり、チームで作品を形にしていくことを目指しています。

アイデアは最初から完成している必要はありません。発案した人の個性を大切にしながら、集まったメンバーが技術や視点を持ち寄って、一緒に企画を育てます。

利用者は得意分野を登録し、アイデアを投稿・検索できます。改善提案や参加申請を通じて企画に関わり、チームではチャット、決定事項、必要な役割や技術、仕様書を整理できます。必要に応じてAIでチームの最終要約も作成できます。

認証はSupabase Auth経由のMicrosoftログインです。アプリはメールアドレスが `@ecc.ac.jp` で終わることを確認しますが、学生・教職員・ゲストやEntraテナントの所属までは区別しません。実際にログインできるアカウントの範囲はEntraとSupabaseの設定にも依存します。詳しくは[Microsoft認証の説明](infra/microsoft-auth.md)を参照してください。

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
- キーワード検索、行動履歴を使う推薦
- 手動で生成する最終要約、Gemini から Groq への切り替え、自主退出
- チームで承認する仕様書と、同じ承認版から作る3種類のPDF
- ブロック、通報送信、問い合わせ、規約同意

今回の内部設計変更はバックエンド API と DB が中心です。フロントエンドには、ローカル開発でのみ使える認証ドメイン切替をコールバックに追加しています。PGlite上で認証ロールを使ったRLSと申請・承認・チーム・チャットのDBフローを確認できます。実Supabaseで2人のアカウントを使う画面操作確認は別途必要です。ローカル起動で公開・ホスティング環境は作成しません。

## AI の費用とデータ

AI は参加中のアイデア投稿者がチーム画面で最終要約の作成・更新を選び、外部送信を確認したときだけ使用します。決定事項の記録や検索では AI を呼び出しません。要約は保存され、再表示では AI を呼び出しません。更新が失敗した場合は前の要約を保持します。生成時には決定事項を優先し、直近40件までの会話を入力上限内で使用します。

Gemini 3.5 Flash Lite を優先し、利用できない場合は Groq の `openai/gpt-oss-20b` に切り替えます。両方利用できない場合はエラーを表示します。要約のアプリ内日次回数制限はありません。切り替え時には1回のリクエストで両プロバイダーに送信される場合があります。各サービスの無料枠や課金状態はアプリから判定できません。`AI_DAILY_LIMIT` は埋め込み API の日次制限に使用します。画像生成は実装していません。投稿画像は任意です。

ローカルでは `.env.example` を参照して秘密値を `.env` に設定します。

```ini
GEMINI_API_KEY=
GROQ_API_KEY=
AI_PROVIDER_ORDER=gemini,groq
GEMINI_MODEL=gemini/gemini-3.5-flash-lite
GROQ_MODEL=openai/gpt-oss-20b
AI_DAILY_LIMIT=5
```

Cloudflare では API Worker の Secrets に `GEMINI_API_KEY` と `GROQ_API_KEY` を登録します。モデル名と順序は `backend/wrangler.jsonc` に設定済みです。キーは Git やフロントに登録しないでください。新しい DB マイグレーションを適用してから API とフロントをデプロイします。

グループからは本人が退出できます。リーダーが退出するときは後任を選択します。最後の1人が退出するとグループを終了し、アイデアをアーカイブします。

## API と DB

API の主なルートは /api/ideas、/api/ideas/search、/api/me、/api/teams、/api/me/notifications、/api/teams/{team_id}/final-summary、/api/specifications です。具体的な入力・出力形式は /docs の OpenAPI を参照してください。

新しい DB 変更は supabase/migrations/ に追加します。20261214000000_backend_features.sql がチーム、会話、通知、AI、仕様書、通報、ブロックを追加し、20261214140000_api_rls_roles.sql と 20261214150000_grant_api_roles_to_postgres.sql がAPI専用RLSロールとローカル接続ユーザーの切替権限を設定します。RLS回帰テストは `npm run test:idea-rls` で実行します。Supabase Storage の画像・PDF バケットは非公開で、閲覧前に API が権限を確認して短時間の署名URLを発行します。

.env、API キー、DB 接続情報、service role key、VAPID 秘密鍵は Git に追加しないでください。

## Cloudflare CI/CD

GitHub Actions のテスト、Cloudflare Workers への公開、初回設定と復旧手順は [Cloudflare CI/CD](infra/cloudflare-cicd.md) を参照してください。
