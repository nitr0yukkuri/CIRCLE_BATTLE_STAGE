"use client";

import { EmptyState,errorMessage,LoadingState } from "@/components/shared";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function SavedScreen({ state }: { state: Pick<ConnectedPageState, "isAuthenticated" | "savedIdeas" | "renderFeed"> }) {
  const { isAuthenticated, savedIdeas, renderFeed } = state;
  return ((isAuthenticated ? ( savedIdeas.isPending ? <LoadingState>アイデアを読み込んでいます…</LoadingState>
        : savedIdeas.error ? <EmptyState title="読み込みに失敗しました" detail={errorMessage(savedIdeas.error)}/>
        : savedIdeas.data?.items.length ? renderFeed(savedIdeas.data.items, "collection-feed") : <EmptyState title="保存した投稿はありません" detail=""/>) : <EmptyState title="保存したアイデアを見るにはログインしてください" detail="ログイン後に保存機能を利用できます。"/>));
}
