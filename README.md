# Waku

## 作品概要

Wakuは、ECCの学生がハッカソンやコンテストに挑戦する仲間を見つけるためのアイデアSNSです。技術力はあるけれど取り組むテーマが決まっていない人と、実現したいアイデアはあるけれど一緒に作る仲間がいない人が、得意分野や関心をきっかけにつながり、チームで作品を形にしていくことを目指しています。

アイデアは最初から完成している必要はありません。発案した人の個性を大切にしながら、集まったメンバーが技術や視点を持ち寄って、一緒に企画を育てます。

## 主な機能

- アイデアの投稿・検索、いいね、保存、改善提案
- 得意分野の登録、参加申請、招待によるチームづくり
- チームチャット、決定事項、役割・技術の整理、仕様書の作成
- 通知、Web Push、チームの最終要約作成

## 技術構成

| 領域 | 技術 |
| --- | --- |
| フロントエンド | Next.js、TypeScript |
| API | FastAPI、Python |
| 認証・データベース・ストレージ | Supabase Auth、PostgreSQL、Supabase Storage |
| ホスティング | Cloudflare Workers |

## 公開アプリ

[Wakuを開く（Cloudflare）](https://waku-frontend.kakeru-181115.workers.dev/)

## 開発者向け

ローカル起動、Microsoft認証、AI・API・DBの設定や詳細は[開発・技術ガイド](infra/README.md)を参照してください。Cloudflareへのデプロイ手順は[Cloudflare CI/CD](infra/cloudflare-cicd.md)にあります。
