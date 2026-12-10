# インフラ基盤

このリポジトリは現時点でアプリ本体がないため、ここには API コンテナのひな形と、その動作を仮の ASGI アプリで確認する CI を置いています。Vercel プロジェクトは GitHub リポジトリに接続済みで、インフラ用ブランチから初回デプロイが自動作成されました。アプリのディレクトリ、DB スキーマや環境変数名は確定しておらず、Supabase の設定と DB 変更は行っていません。

## 想定構成と環境

資料の候補は Next.js / Vercel、FastAPI / Render、Supabase PostgreSQL・Auth・Realtime・Storage です。採用先はチームで確定してください。ローカル、ステージング、本番で接続先と秘密情報を分離し、実データをローカルや検証環境にコピーしないでください。各環境で HTTPS、許可する CORS オリジン、認証リダイレクト URL を個別に設定します。

公開してよい Supabase の公開キーと、それ以外の秘密鍵を区別してください。service_role / secret key、DB 接続情報、OAuth クライアントシークレット、AI API キー、VAPID 秘密鍵はサーバー側の秘密情報管理にのみ設定し、`NEXT_PUBLIC_` を付けず、Git やログにも出しません。`.env.example` には値を記入しません。キーの露出時は無効化・再発行します。

## API コンテナ

`backend/Dockerfile` は FastAPI 用の出発点です。配置や起動方法はバックエンド担当と合意した後に合わせてください。

前提:

- ビルドコンテキストのルートに `requirements.txt` とアプリのコードがあり、依存関係に `uvicorn` が含まれる。
- 既定の ASGI エントリポイントは `app.main:app`。異なる場合はサーバー側の `ASGI_APP` を設定する。
- `PORT` を使用し、全インターフェースで待ち受ける。非 root ユーザーで動作する。
- `infra/backend/dockerignore.example` をビルドコンテキストの `.dockerignore` にコピーし、実際の構成に合わせて機密ファイルを追加する。

アプリが用意できたら、リポジトリルートから以下の `backend` を実際のディレクトリ名に置き換えて確認します。

```sh
cp infra/backend/dockerignore.example backend/.dockerignore
docker build -f infra/backend/Dockerfile -t circle-api:local backend
docker run --rm -p 8000:8000 --env-file backend/.env circle-api:local
```

`backend/.env` は開発用の値を各自で用意します。ヘルスチェックのパスは API 実装後に決め、ホスティング先に設定してください。PDF 出力用の Playwright やブラウザー、日本語フォントはこのイメージに含まれません。バックエンドのバージョン・OS 依存関係・必要なブラウザーを確定してから追加し、日本語 PDF の生成を検証してください。

## CI とリリース

`.github/workflows/infra-checks.yml` は PR、main への push、手動実行で環境ファイルの除外と、仮のアプリによるコンテナのビルド・起動・ポート・非 root 実行を確認します。実際の API のテスト、依存関係の脆弱性検査、フロントのビルド、マイグレーションの検証は、各コードと実行方法が確定したら追加してください。この CI はデプロイや DB 更新をしません。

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
