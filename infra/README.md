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

AI はチームの最終要約で使用します。Gemini 3.5 Flash Lite を優先し、利用できない場合は Groq の `openai/gpt-oss-20b` に切り替えます。両方利用できない場合は生成に失敗します。

API は外部アカウントのクレジットや課金状態を判定できません。Gemini と Groq の利用枠や料金を確認してから、それぞれの API キーを設定してください。AI画像生成は含みません。

## データ保護

- バックエンドは JWT で利用者を識別し、サーバー側でチーム・所有者を確認します。DB 接続に service role を使うルートも、API 側で認可を実行します。
- 公開プロフィールと非公開プロフィールを分けます。メール、学年、年齢は公開 DTO に含めません。
- アイデア画像と仕様書 PDF は非公開バケットに保管し、権限確認後に期限付き署名 URL を返します。
- 検索はキーワード検索を使用します。最終要約のチーム情報は、参加中のアイデア投稿者が送信を確認したときだけ外部AIに送信します。

## 現在の範囲

このブランチは API と DB の実装です。フロント画面との結合、ECC Microsoft ログインのローカル設定、端末ごとのWeb Push確認、PDFの日本語表示確認は別途必要です。退会・データ保持期間、卒業後の停止、通報の対応者・管理画面は実装対象外です。
