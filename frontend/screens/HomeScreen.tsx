"use client";

import { EmptyState,errorMessage,Tabs,LoadingState } from "@/components/shared";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function HomeScreen({ state }: { state: Pick<ConnectedPageState, "homeTab" | "selectHomeTab" | "feedQuery" | "homeIdeas" | "renderFeed" | "homeTabs"> }) {
  const { homeTab, selectHomeTab, feedQuery, homeIdeas, renderFeed, homeTabs } = state;
  return (<>
        <Tabs className="home-tabs" items={homeTabs} selected={homeTab} onSelect={selectHomeTab}/>
        {feedQuery.isPending ? <LoadingState>アイデアを読み込んでいます…</LoadingState>
          : feedQuery.error ? <EmptyState title="読み込みに失敗しました" detail={errorMessage(feedQuery.error)}/>
          : homeIdeas.length ? renderFeed(homeIdeas)
          : <EmptyState title="まだアイデアがありません" detail="最初のアイデアを投稿して、仲間を集めましょう。"/>}
      </>);
}
