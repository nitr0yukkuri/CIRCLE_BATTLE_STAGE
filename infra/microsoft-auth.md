# ECC 向け Microsoft ログインのインフラ設定

状態: **プレビュー用の認証基盤を設定・単体検証済み**（2026-12-11）。ECC テナントの Entra アプリを登録し、プレビュー用 Supabase の Azure プロバイダーに接続しました。ECC アカウントを使い、一時的なローカルコールバックで OAuth と Supabase のセッション発行を確認しています。

この単体確認はアプリ画面のログイン機能や学生判定を検証したものではありません。アプリの Microsoft ログイン連携は追加しましたが、API の認証・認可と学生判定は未実装です。本番向けの認証設定と公開可否は未確定です。

## プレビュー環境の現在値

- Vercel の `circle-battle-stage` は Next.js、ルートディレクトリ `frontend` で設定済み。検証用 Supabase の公開 URL と公開キーを Preview と Production に設定しています。公開サイトでの認証確認のための一時的な共有であり、実運用前に本番用プロジェクトへ分離してください。
- Supabase の `circle-spark-preview` は東京リージョンの Free プランです。Azure プロバイダーは ECC の単一テナントを対象に有効化しています。Supabase プロジェクト内の `main` はそのプロジェクトの本番ブランチですが、Vercel の Production には接続していません。
- Supabase Auth の Site URL は `http://localhost:3000` です。公開サイトの `https://circle-battle-stage.vercel.app/auth/callback` と認証連携 PR のプレビュー用コールバックを Redirect URL に追加しています。別のプレビューやローカルでログインを試す場合は、利用する環境の正確なコールバック URL も追加してください。
- Entra のシークレットは 2026-12-11 に 180 日の期限で作成しました。管理画面で実際の期限を確認し、期限前にローテーションしてください。値はリポジトリに記録しません。
- Vercel 連携は公開キーに加え、service role キーや DB 接続情報も Preview に設定します。プレビューのビルドに権限の強い情報が渡るため、実データ投入前に Preview で実行できるコードの制限と必要な変数の範囲を見直してください。

## 認証の流れ

1. Vercel 上のフロントエンドから Supabase Auth の Azure プロバイダーでログインを開始する。
2. Microsoft Entra ID で本人がサインインする。
3. Entra の登録済みコールバック先である Supabase Auth に戻り、Supabase が認証を処理する。
4. Supabase が許可済みのアプリのコールバックへ戻す。アプリでセッションを確立し、API とデータへのアクセスを認可する。

Microsoft アカウントで認証できることと ECC の学生であることは別です。同じテナントの教職員やゲストを含む可能性があるため、テナント制限やメールのドメインだけで学生認定しないでください。ECC 側が提供・承認する根拠を確認し、サーバー側で学生資格を検証できるまでは学生限定を満たしたものとして公開しません。

## 環境ごとに必要な値

| 項目 | 設定先 | 扱い |
| --- | --- | --- |
| Supabase プロジェクト URL と公開可能なキー | フロントエンドの各環境 | 公開可能。開発・検証・本番を分離する |
| Supabase の Site URL と許可するリダイレクト URL | 各 Supabase プロジェクトの Auth URL Configuration | 各環境の実在する HTTPS URL とローカル開発 URL を登録する |
| Entra のテナント ID とアプリケーション ID | Microsoft Entra と対応する Supabase の Azure プロバイダー設定 | 対象の組織と環境を取り違えない |
| Entra のクライアントシークレット | 対応する Supabase の Azure プロバイダー設定 | 秘密情報。Git、ブラウザー、チャットに貼らず、有効期限と更新手順を管理する |

## 設定手順

1. ECC の情報システム担当に、外部アプリの登録・同意が可能か、対象テナント、学生を判定する方法を確認する。組織のポリシーによっては管理者の同意が必要。テナントを指定しても学生だけに限定されるわけではない。
2. 開発・検証・本番で Supabase プロジェクトと認証設定を分ける。各 Supabase プロジェクトの URL と認証コールバック URL を確認する。
3. 権限のある担当者が Microsoft Entra ID でアプリを登録し、対象の組織アカウントを設定する。Web のリダイレクト URI に、対応する Supabase の `https://<project-ref>.supabase.co/auth/v1/callback` を登録する。実際の URL は Supabase ダッシュボードで確認する。
4. 各 Supabase プロジェクトの Auth の Azure プロバイダーに、その環境用のアプリケーション ID、シークレット、ECC が確認したテナント URL `https://login.microsoftonline.com/<tenant-id>` を設定する。シークレットをリポジトリや `NEXT_PUBLIC_` 変数に入れない。
5. Supabase の Site URL とリダイレクト許可先を環境ごとに設定する。アプリ側のコールバックパスは認証実装時に確定する。ワイルドカードは必要最小限にし、信頼しない URL に認証後のユーザーを戻さない。
6. フロントエンド実装時に Supabase Auth で `azure` プロバイダーと `email` スコープを指定し、コールバックとセッション処理を実装する。API は利用する Supabase JWT の署名・issuer・audience・有効期限を検証し、利用者の認可をサーバー側で実施する。
7. 学生判定方法を ECC と確定し、テスト環境で有効な学生・非学生・別テナント・未認証の各ケースを検証する。期限切れ、許可されていないリダイレクト、ログアウトと再ログイン、別チームのデータ取得拒否も確認する。

設定時に秘密値の送付は不要です。シークレットは各管理画面に直接登録してください。

参考: [Supabase の Microsoft ログイン設定](https://supabase.com/docs/guides/auth/social-sign-in/auth-azure)、[Supabase のリダイレクト URL](https://supabase.com/docs/guides/auth/redirect-urls)、[Microsoft の利用者・管理者の同意](https://learn.microsoft.com/en-us/entra/identity/enterprise-apps/user-admin-consent-overview)。
