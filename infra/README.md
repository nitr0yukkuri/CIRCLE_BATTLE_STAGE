# インフラ基盤

このリポジトリには `frontend/` の Next.js アプリ、`backend/` の FastAPI 基盤、`supabase/` のローカル設定と初期マイグレーションがあります。ローカル起動手順はルートの [README](../README.md) を参照してください。Vercel と Supabase の Preview 環境を接続し、Microsoft 認証基盤を単体検証済みです。アプリ上の認証機能、本番向け接続、外部 API キーは未設定です。

## 想定構成と環境

仕様書の技術構成に合わせて、Next.js、FastAPI、Supabase PostgreSQL・Auth・Realtime・Storage をローカルで起動できます。本番のホスティング先と課金先はチームで確定してください。ローカル、ステージング、本番で接続先と秘密情報を分離し、実データをローカルや検証環境にコピーしないでください。各環境で HTTPS、許可する CORS オリジン、認証リダイレクト URL を個別に設定します。

公開してよい Supabase の公開キーと、それ以外の秘密鍵を区別してください。service_role / secret key、DB 接続情報、OAuth クライアントシークレット、AI API キー、VAPID 秘密鍵はサーバー側の秘密情報管理にのみ設定し、`NEXT_PUBLIC_` を付けず、Git やログにも出しません。`.env.example` の秘密値は空欄にし、ローカルの接続値は `npm run env:local` で無視対象ファイルへ生成します。キーの露出時は無効化・再発行します。

## API コンテナ

`infra/backend/Dockerfile` は `backend/` をビルドコンテキストとして FastAPI API を構築します。現在の API は `/health` と空の `/api/ideas/feed` を提供します。

前提:

- ビルドコンテキストのルートに `requirements.txt` とアプリのコードがあり、依存関係に `uvicorn` が含まれる。
- 既定の ASGI エントリポイントは `app.main:app`。異なる場合はサーバー側の `ASGI_APP` を設定する。
- `PORT` を使用し、全インターフェースで待ち受ける。非 root ユーザーで動作する。
- `backend/.dockerignore` が秘密ファイルと不要な開発ファイルを除外する。

リポジトリルートから以下で起動します。

```sh
npm run api:up
```

`npm run api:down` で API コンテナを停止します。コンテナにはルートの無視対象 `.env` から環境変数を渡します。PDF 出力用の Playwright ブラウザーと日本語フォントはまだ含まれません。PDF 機能を実装する段階で必要なブラウザーとフォントを追加し、日本語表示を確認してください。

## API 共通基盤

- `backend/app/core/config.py` が `.env` と環境変数を読み込みます。`APP_ENV` は `development`、`test`、`production`、ログレベルは `LOG_LEVEL` で指定します。
- `DATABASE_URL` が設定されている場合、FastAPI 起動時に psycopg connection pool を開き、終了時に閉じます。DB を使うルートは `get_db_connection` を依存関数として利用します。未設定時は API 自体は起動しますが、DB 接続依存の処理は 503 を返します。
- API エラーは `{"error":{"code":"...","message":"..."}}` 形式です。入力検証エラーは `details` にフィールド位置と理由を含めます。予期しないエラーの詳細はレスポンスに含めません。
- リクエストログにはメソッド、パス、ステータス、処理時間、request ID を記録します。Authorization ヘッダーや本文はログに出しません。`X-Request-ID` は検証して応答ヘッダーにも返します。
- ページネーションの共通型は `app/core/pagination.py` にあります。`limit` は1〜100、既定値20、`cursor` は最大512文字です。カーソル内容と並び順は各一覧 API で定義します。

## DB マイグレーション

Supabase CLI が `supabase/migrations/` の SQL を管理します。新しい変更は既存 migration を書き換えず、リポジトリルートから `npx supabase migration new <説明>` で新規ファイルを作成し、SQL を追加します。ローカル Supabase 起動時に未適用分が適用され、適用一覧は `npx supabase migration list --local` で確認します。既存データを消す `db reset` はローカル DB を初期化する操作なので、通常の適用確認には使いません。

## CI とリリース

`.github/workflows/infra-checks.yml` は PR、main への push、手動実行で環境ファイルの除外と、仮の ASGI アプリを使ったコンテナのビルド・起動・非 root 実行を確認します。実際の FastAPI API、フロントのビルド、マイグレーション検証は CI にまだ追加していません。この CI はデプロイや DB 更新をしません。

リリース時はフロント・API・DB を同じ変更計画で扱います。DB マイグレーションはレビューし、ローカルとステージングでテスト、バックアップと復旧を確認してから本番へ適用します。アプリとスキーマは互換期間を設けて段階的に変更し、復旧時にデータを失う可能性のある操作は事前に手順を確認してください。アプリの旧版への切り戻しだけで DB 変更が戻るとは限りません。

## 公開前に必要な作業

1. 管理するチームと課金先、Vercel / Render / Supabase の採否、ドメイン、各環境と権限を決める。
2. ECC の Microsoft 認証・学生判定を確認し、環境ごとに認証の許可先を設定する。
3. テーブルとアクセス経路に合わせて RLS / RBAC を実装し、別チームや非公開プロフィールへのアクセス拒否、非公開 Storage と Realtime の権限を検証する。service role は RLS を回避するため、バックエンドでも利用者ごとの認可を検証する。
4. ヘルスチェック・監視・通知・秘密情報を含まないログ、外部 AI のタイムアウトと利用上限を設定する。AI の障害時もコア機能が動くことを実装後に確認する。
5. バックアップの頻度・保存期間・復旧目標を決め、復元テストを実施する。Web Push の端末対応と PDF の日本語表示を実機で確認する。
6. 未認証の書き込み拒否、別チームの情報取得拒否、同時承認時の定員超過防止、AI 停止時の継続、同一版 PDF と API 契約の整合を受け入れテストする。

Microsoft アカウントを使った ECC 向け認証の具体的な準備は [認証の設定手順](microsoft-auth.md) を参照してください。

参考: [Supabase の環境管理](https://supabase.com/docs/guides/deployment/managing-environments)、[Vercel の環境変数](https://vercel.com/docs/environment-variables)。
