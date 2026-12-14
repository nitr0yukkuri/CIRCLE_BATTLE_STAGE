# インフラ・ローカル開発

Spark のバックエンドをローカルで動かす構成です。Docker Compose で FastAPI を動かし、Supabase CLI で PostgreSQL、Auth、Realtime、Storage をローカル起動します。この設定はクラウドへのデプロイや有料ホスティングを行いません。

## セットアップ

リポジトリルートの README の手順に従います。

- npm run supabase:start — ローカル Supabase とマイグレーション
- npm run env:local — JWT secret、DB URL、Supabase キーを Git 管理外の環境ファイルへ保存
- npm run api:up — FastAPI コンテナ
- npm run dev — Next.js フロントエンド
- npm run api:down / npm run supabase:stop — 停止

.env と frontend/.env.local はローカル専用です。実際の秘密値を Git、チャット、ログに貼らないでください。API の service role key はサーバーの .env のみで使います。

## 認証・利用者条件

FastAPI は Supabase JWT の署名、有効期限、issuer、audience、role を検証します。トークン内メールのドメインが ecc.ac.jp と一致する利用者を許可します。アドレスのローカル部分が存在することも確認します。教職員・ゲストを分ける判定はせず、ECC ドメイン利用者をすべて通します。

## AI と料金

AI の接続は任意です。Gemini 3.5 Flash Lite を優先し、使えない場合は OpenAI GPT-6 Luna に切り替えます。どちらにも接続できない場合はテンプレート回答またはキーワード検索を使います。

API は外部アカウントのクレジットや課金状態を判定できません。OpenAI API は従量課金になる場合があります。無料クレジットがあるアカウントで使うか、チームで費用を確認してから `OPENAI_API_KEY` を設定してください。Gemini の無料枠もアカウントとモデルにより異なります。AI画像生成は含みません。

## データ保護

- バックエンドは JWT で利用者を識別し、サーバー側でチーム・所有者を確認します。DB 接続に service role を使うルートも、API 側で認可を実行します。
- 公開プロフィールと非公開プロフィールを分けます。メール、学年、年齢は公開 DTO に含めません。
- アイデア画像と仕様書 PDF は非公開バケットに保管し、権限確認後に期限付き署名 URL を返します。
- 意味検索とアイデアのベクトル作成は外部AIを使用します。ベクトル作成はアイデア投稿者の同意、意味検索は検索リクエストの同意が必要です。チーム情報は全員の同意がない限り送信しません。

## 現在の範囲

このブランチは API と DB の実装です。フロント画面との結合、ECC Microsoft ログインのローカル設定、端末ごとのWeb Push確認、PDFの日本語表示確認は別途必要です。退会・データ保持期間、卒業後の停止、通報の対応者・管理画面は実装対象外です。
