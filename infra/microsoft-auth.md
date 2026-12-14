# ECC アカウントでの Microsoft ログイン

## 利用条件

利用者は Microsoft Entra ID を使って Supabase Auth にログインし、FastAPI に Supabase の access token を送ります。API はトークンの署名、有効期限、issuer、audience、role を検証します。

メールアドレスのドメインが ecc.ac.jp のアカウントを許可します。教職員・ゲストを学生判定から除外する処理はありません。@ecc.ac.jp のアドレスでログインできる利用者は全員対象です。ログインコールバック、API、Supabase の RLS が同じ条件を確認します。メールは公開プロフィールや API の公開レスポンスに含めません。

## ローカル構成

1. Docker Desktop を起動します。
2. npm run supabase:start を実行してローカル Supabase を起動します。
3. npm run env:local を実行します。SUPABASE_URL、公開キー、service role key、DB URL、JWT secret がローカルの .env に保存されます。
4. Supabase Auth のローカル Azure プロバイダーに Microsoft Entra の Client ID、Client Secret、Tenant URL を設定します。秘密情報を Git、チャット、ブラウザー側の環境変数に入れないでください。
5. OAuth のリダイレクト URI を、使用するローカル Supabase の Auth callback と、アプリ側の callback に合わせます。
6. FastAPI を起動し、ECC メールで得た Supabase access token を Authorization: Bearer に付けて API に接続します。

ローカル Auth に Microsoft の値が未設定でも、Supabase と FastAPI 自体の起動確認はできますが、Microsoft ログインはできません。Entra と Supabase の管理者が、実際のテナントとリダイレクト URI を確認してください。

## 料金

このリポジトリの標準手順はローカル開発です。新しい有料ホスティング環境を作成しません。Microsoft Entra / Supabase Auth の既存設定や組織契約は別管理です。必要な場合は担当者が現在の利用プランと費用条件を確認してください。

参考: [Supabase の Microsoft ログイン設定](https://supabase.com/docs/guides/auth/social-sign-in/auth-azure)、[Supabase のリダイレクト URL](https://supabase.com/docs/guides/auth/redirect-urls)、[Supabase CLI の status](https://supabase.com/docs/reference/cli/supabase-config)

