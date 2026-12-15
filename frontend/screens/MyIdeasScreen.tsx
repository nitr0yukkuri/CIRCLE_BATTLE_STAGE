"use client";

import { EmptyState,errorMessage,LoadingState } from "@/components/shared";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function MyIdeasScreen({ state }: { state: Pick<ConnectedPageState, "isAuthenticated" | "myIdeas" | "renderFeed"> }) {
  const { isAuthenticated, myIdeas, renderFeed } = state;
  return ((isAuthenticated ? ( myIdeas.isPending ? <LoadingState>アイデアを読み込んでいます…</LoadingState>
        : myIdeas.error ? <EmptyState title="読み込みに失敗しました" detail={errorMessage(myIdeas.error)}/>
        : myIdeas.data?.items.length ? renderFeed(myIdeas.data.items, "collection-feed") : <EmptyState title="まだ投稿がありません" detail=""/>) : <EmptyState title="自分のアイデアを見るにはログインしてください" detail="ログイン後に投稿したアイデアを確認できます。"/>));
}
