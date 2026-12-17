"use client";

import { EmptyState,errorMessage,LoadingState } from "@/components/shared";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function MyIdeasScreen({ state }: { state: Pick<ConnectedPageState, "isAuthenticated" | "myIdeas" | "renderFeed"> }) {
  const { isAuthenticated, myIdeas, renderFeed } = state;
  const publishedIdeas = (myIdeas.data?.items ?? []).filter(idea => idea.status !== "draft");
  return ((isAuthenticated ? ( myIdeas.isPending ? <LoadingState>アイデアを読み込んでいます…</LoadingState>
        : myIdeas.error ? <EmptyState title="読み込みに失敗しました" detail={errorMessage(myIdeas.error)}/>
        : publishedIdeas.length ? renderFeed(publishedIdeas, "collection-feed", true) : <EmptyState title="まだ投稿がありません" detail=""/>) : <EmptyState title="自分のアイデアを見るにはログインしてください" detail="ログイン後に投稿したアイデアを確認できます。"/>));
}
