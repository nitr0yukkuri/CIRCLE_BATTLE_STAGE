# Waku の GitHub Actions / Cloudflare CI/CD

## 動作

- PR ではフロントの型チェックと OpenNext ビルド、バックエンドのテスト、RLS 回帰テスト、Worker 設定テストを実行します。本番への公開は行いません。
- `main` への push では同じ検証が成功した場合だけ、本番 API とフロントを順に公開します。新しい `main` が既に存在する場合は古い実行の公開を省略します。
- 公開後にフロント、API の `/health`、公開アイデア一覧、CORS を確認します。認証済み投稿や Microsoft ログインは、この確認では検証しません。
- Supabase のマイグレーションは自動適用しません。変更時は旧版との互換性を確認し、別途レビューして適用してください。

## 初回設定

1. Cloudflare の対象アカウントで、既存の `spark-api-yrlq` と `waku-frontend` を確認します。Workers Scripts の編集を対象アカウントに限定した API トークンを用意します。Hyperdrive は既存のキャッシュ無効の設定を使用します。
2. GitHub の **Settings → Secrets and variables → Actions** で次の値を設定します。値をログ、Git、チャットに貼らないでください。

| 種類 | 名前 | 内容 |
| --- | --- | --- |
| Secret | `CLOUDFLARE_API_TOKEN` | 対象 Worker を公開できる Cloudflare API トークン |
| Secret | `CLOUDFLARE_ACCOUNT_ID` | 対象 Cloudflare アカウント ID |
| Secret | `SPARK_HYPERDRIVE_ID` | API が使用する既存の Hyperdrive ID |
| Variable | `NEXT_PUBLIC_API_URL` | API の公開 URL、現在は `https://spark-api-yrlq.kakeru-181115.workers.dev` |
| Variable | `NEXT_PUBLIC_SUPABASE_URL` | API とフロントが使用する同じ Supabase プロジェクト URL |
| Variable | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | そのプロジェクトの publishable / anon キー |

Supabase の service role key、JWT secret、Microsoft Client Secret、AI キーはフロント変数に登録しません。API の秘密値は Cloudflare の API Worker Secrets に設定します。既存の Worker Secrets は Wrangler の通常の deploy で保持されます。

最終要約を使う場合は API Worker Secrets に `GEMINI_API_KEY` と `GROQ_API_KEY` を設定します。モデルと優先順は `backend/wrangler.jsonc` の `GEMINI_MODEL`、`GROQ_MODEL`、`AI_PROVIDER_ORDER` を確認してください。DB マイグレーションの適用後にデプロイします。

3. GitHub の `main` に利用可能なブランチ保護を設定し、PR のテスト成功を必須にします。設定可能な項目は GitHub のプランと権限に依存します。
4. 設定を確認してから CI/CD の変更を `main` にマージします。マージによる push で初回の本番公開が実行されます。結果は **Actions → Infrastructure checks** で確認します。

## 公開に失敗したときの自動ロールバック

公開の直前に、API と フロント の Worker が使っている現在のバージョンを記録します。API の公開、フロントの公開、公開後の確認のどれかが失敗した場合、両方の Worker を記録したバージョンへ自動で戻します（`scripts/cloudflare-rollback.mjs`）。

- 戻すのは Worker のコードと配信ファイルだけです。Supabase のマイグレーションは戻りません。DB を変更する場合は、旧版の Worker でも動くようにしてから適用してください。
- 初回公開など、記録できるバージョンがない Worker は戻せません。ジョブの警告に表示されます。
- ロールバック自体が失敗した場合はジョブが赤くなり、`::error::` に手動で戻す Worker 名が出ます。Cloudflare の Deployments から直前のバージョンを選んで戻してください。
- 新しい `main` が既にある場合は公開しないため、ロールバックも実行しません。

## 失敗時

Actions の失敗したジョブを確認します。設定不足の場合は Secrets / Variables を修正し、該当する `main` の実行を再実行します。公開後の確認に失敗した場合、API とフロントのどちらまで公開されたかをログで確認します。必要に応じて Cloudflare の各 Worker の **Deployments** から正常だったバージョンへ戻してください。DB の変更は Worker のロールバックでは戻りません。

Cloudflare の Workers Builds を別途有効にすると二重公開の原因になります。この構成では GitHub Actions が公開を担当します。
