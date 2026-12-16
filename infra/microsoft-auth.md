# ECC アカウントでの Microsoft ログイン

## 現在の状態

フロントは Microsoft の OAuth を Supabase Auth 経由で開始し、FastAPI と Supabase RLS でも `@ecc.ac.jp` を確認します。Cloudflare Workers 上のフロントと、公開 API のヘルスチェック・一覧取得は確認済みです。Microsoft の実ログインと、ログイン後の認証付き操作は未確認です。Entra と Supabase の本番設定は管理画面にあり、このリポジトリから値や状態は確認できません。

## 認証の流れ

1. ブラウザーが Supabase Auth に Microsoft OAuth（provider `azure`、scope `email`）を要求し、アプリの `/auth/callback` を戻り先に指定します。`@supabase/ssr` が PKCE の verifier を Cookie に保存します。
2. Supabase Auth が Entra に認証を依頼します。Entra から戻る先は Supabase Auth 自身の callback です。
3. Supabase Auth が認証後の code をフロントの `/auth/callback` に渡します。Next.js の callback が code を session に交換して `getUser()` で確認し、`@ecc.ac.jp` 以外は sign out します。
4. ブラウザーは Supabase access token を FastAPI に送ります。API は署名・issuer・audience・有効期限・subject・role を検証した後、メールのドメインも確認します。DB の RLS も同じ学校メール条件を適用します。

### 2つの callback は別物

| 設定場所 | 登録する URL | 目的 |
| --- | --- | --- |
| Microsoft Entra アプリ登録の Web Redirect URI | `https://<PROJECT_REF>.supabase.co/auth/v1/callback` | Entra から Supabase Auth に戻る |
| Supabase Auth の URL Configuration → Redirect URLs | `https://waku-frontend.kakeru-181115.workers.dev/auth/callback` | Supabase Auth からフロントへ戻る |
| Supabase Auth の Site URL | `https://waku-frontend.kakeru-181115.workers.dev` | redirectTo が使えない場合などの fallback |

Entra に登録するのは Supabase の callback です。フロントの URL を Entra の callback として登録しないでください。Supabase の Redirect URLs には本番の exact URL と、開発用 URL を必要な分だけ追加します。ワイルドカードで全 preview を許可する設定は本番では避けます。

## アカウント範囲の判断

アプリの明示的な条件はメールアドレスが `@ecc.ac.jp` で終わることです。学生専用の判定ではなく、教職員・条件に合うゲストも含みます。Entra のテナント設定とアプリのメール判定は別の制御です。テナントを限定しても、学生グループのみを許可する処理にはなりません。

ECC のディレクトリに所属するユーザーと、そのディレクトリに招待されたゲストだけが対象なら、Entra アプリ登録を単一テナントにし、Supabase の Azure Tenant URL に ECC の tenant ID を指定する構成が候補です。単一テナントでも同じディレクトリ内の guest user は利用できます。他テナント所属の学生も許可する必要があるなら、この設定だけで排除されるため、実際の利用者範囲を管理者と確認してから決めてください。

このリポジトリのフロント・API・RLS は Entra の `tid`、学生グループ、明示的な verified-domain claim を独自には検査しません。Supabase の Microsoft Auth ガイドは、該当するアプリ登録では Entra の `xms_edov` optional claim を構成するよう推奨しています。ECC のメールドメインをアクセス条件に使う前に、Entra の対応するアプリ登録と Supabase Auth のメール検証動作を管理者が確認してください。

## ローカル開発

1. Docker Desktop を起動し、`npm run supabase:start`、`npm run env:local` を実行します。
2. ルートの Git 管理外 `.env` に次を設定します。
   - `SUPABASE_AUTH_EXTERNAL_AZURE_CLIENT_ID`: Entra アプリの Application (client) ID
   - `SUPABASE_AUTH_EXTERNAL_AZURE_SECRET`: Client Secret の **Value**
   - `SUPABASE_AUTH_EXTERNAL_AZURE_URL`: 任意。特定テナントを使う場合は `https://login.microsoftonline.com/<tenant-id>`
3. Entra アプリ登録の Web Redirect URI に `http://localhost:54321/auth/v1/callback` を登録します。Supabase Auth のローカル設定には `http://localhost:3000/auth/callback` が許可済みです。
4. `npm run supabase:stop`、`npm run supabase:start` でローカル Auth を再起動してから、API とフロントを起動します。

Tenant URL を空にすると Supabase Auth の既定値は `https://login.microsoftonline.com/common` です。Entra アプリ登録の Supported account types もログイン可能なアカウント範囲を制御するので、Tenant URL と矛盾しないよう設定してください。ローカルで Microsoft の値がなくても Supabase・API の起動確認はできますが、Microsoft ログインはできません。

## 本番設定

### Microsoft Entra

- OAuth アプリ登録の Platform は Web にします。
- Supported account types は、利用者の実際のディレクトリ所属に基づいて選びます。ECC の単一テナントに限定する場合は、単一テナントを選びます。
- Web Redirect URI は Supabase Auth の callback（上の表）にします。Supabase の Project URL がカスタム Auth domain の場合は、その実際の callback URL を使います。
- Client Secret は Value を Supabase に設定します。Secret ID は使いません。有効期限を記録し、期限前に更新します。
- 必要に応じて Entra の optional claims で `xms_edov` を設定し、Microsoft/Supabase 側のメール検証動作を確認します。

### Supabase Auth

- Azure provider を有効にし、Client ID と Client Secret を設定します。
- ECC の単一テナントに限定するなら Azure Tenant URL を `https://login.microsoftonline.com/<ECC_TENANT_ID>` にします。利用対象に応じて `common` などを選ぶ場合も、Entra の Supported account types と合わせます。
- URL Configuration の Site URL と Redirect URLs を上の表どおりに設定します。
- Client Secret は Supabase Auth provider 設定に置きます。Cloudflare の `NEXT_PUBLIC_*` 変数やブラウザーには置きません。

### Cloudflare

- フロントの Build variables は `NEXT_PUBLIC_API_URL`、`NEXT_PUBLIC_SUPABASE_URL`、`NEXT_PUBLIC_SUPABASE_ANON_KEY` の公開値だけにします。
- API Worker では Supabase URL と Auth issuer / audience の値を実際の Supabase project に合わせます。API は `SUPABASE_JWT_SECRET` が設定されている場合 HS256、未設定の場合は Supabase JWKS（既定では `<SUPABASE_URL>/auth/v1/.well-known/jwks.json`）で署名を検証します。実プロジェクトの signing keys に合う方式を使い、認証後の API 操作で 401 が出たら issuer・audience・signing key を確認します。
- DB 接続情報や service role key を使う処理がある場合、それらは API Worker の secret として管理し、フロントの公開変数には入れません。

## 完了確認

- ECC 対象ユーザーでログインし、アプリの callback 後も session が維持される。
- `@ecc.ac.jp` 以外の Microsoft アカウントはアプリで拒否され、Supabase session が残らない。
- 有効な ECC session で認証付き API 操作が通り、トークンなし・不正署名・別ドメインは拒否される。
- 意図したユーザー範囲（学生・教職員・ゲスト）が Entra の Supported account types とテナント設定に一致する。

Microsoft client secret、ECC tenant ID、Supabase project の実設定は GitHub に含めません。Client Secret は Supabase Dashboard の Auth provider 設定へ、tenant ID は同じ設定と必要な local `.env` へ、管理者が直接入力してください。

参考: [Supabase の Microsoft ログイン設定](https://supabase.com/docs/guides/auth/social-sign-in/auth-azure)、[Supabase のリダイレクト URL](https://supabase.com/docs/guides/auth/redirect-urls)、[Supabase CLI config](https://supabase.com/docs/guides/local-development/cli/config)、[Microsoft Entra の single/multitenant アプリ](https://learn.microsoft.com/entra/identity-platform/single-and-multi-tenant-apps)
