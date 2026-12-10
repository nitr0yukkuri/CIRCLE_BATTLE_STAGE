# Spark — CIRCLE_BATTLE_STAGE

ECC学生がアイデアを投稿し、共感した仲間とチームを作るWebアプリです。サービス名は Spark です。

## 開発環境

- Node.js 20.9 以上
- npm 10 以上
- Docker Desktop（Supabase ローカル環境と API コンテナ用）
- Next.js / TypeScript / Tailwind CSS / shadcn/ui / TanStack Query
- FastAPI / Python 3.12 / Pydantic
- Supabase CLI（PostgreSQL、Auth、Realtime、Storage、pgvector）

## 起動

1. Docker Desktop を起動し、エンジンが利用可能になるまで待ちます。
2. リポジトリルートで `npm install` を実行します。
3. `npm run supabase:start` でローカル Supabase（PostgreSQL、Auth、Realtime、Storage）を起動します。マイグレーションは起動時に適用されます。
4. `npm run env:local` でローカル Supabase の接続値から、Git 管理外の `.env` と `frontend/.env.local` を生成します。既存のファイルがある場合は上書きしないため、必要に応じて退避してから実行してください。
5. `npm run api:up` で FastAPI コンテナを起動します。
6. 別のターミナルで `npm run dev` を実行し、`http://localhost:3000` を開きます。

API のヘルスチェックは `http://localhost:8000/health`、開発用 OpenAPI は `http://localhost:8000/docs` です。Supabase Studio は既定で `http://127.0.0.1:54323` です。

## リポジトリ構成

- `frontend/` — Next.js アプリ、Spark 画面、共通 UI、Supabase/TanStack Query クライアント
- `backend/` — FastAPI アプリ、設定、API ルート
- `supabase/` — ローカル Supabase 設定、DB マイグレーション、開発用 seed
- `infra/` — API コンテナと CI の基盤

`.env`, `.env.local`, API キー、Supabase service role key は Git に追加しないでください。`.env.example` の秘密値は空で、URL はローカル開発用の例です。

Microsoft Entra ID の ECC 学生認証、外部 AI、Web Push は仕様書で未確定事項が残るため、ローカル環境には秘密情報を設定していません。認証プロバイダーの設定前はログイン UI はデモ表示です。

## 実装状況

- `supabase/migrations/` はプロフィールの匿名・非公開分離、アイデア、タグ、画像メタデータ、いいね、保存、提案の初期スキーマと RLS を定義します。
- FastAPI は `/health` と空の `/api/ideas/feed` を公開する骨組みです。認証検証と各機能 API は未実装です。
- フロントは既存の Spark 画面を含み、ログイン・投稿・反応は現在デモ用の画面状態です。永続化は未接続です。
- チーム、リアルタイムチャット、通知、AI、仕様書 PDF、運営機能は次の実装段階です。
