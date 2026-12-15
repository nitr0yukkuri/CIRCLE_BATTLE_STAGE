"use client";

import { EmptyState,errorMessage,Tabs,LoadingState } from "@/components/shared";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function HomeScreen({ state }: { state: Pick<ConnectedPageState, "homeTab" | "setHomeTab" | "feedQuery" | "homeIdeas" | "renderFeed" | "homeTabs"> }) {
  const { homeTab, setHomeTab, feedQuery, homeIdeas, renderFeed, homeTabs } = state;
  return (<>
        <Tabs className="home-tabs" items={homeTabs} selected={homeTab} onSelect={setHomeTab}/>
        {feedQuery.isPending ? <LoadingState>アイデアを読み込んでいます…</LoadingState>
          : feedQuery.error ? <EmptyState title="読み込みに失敗しました" detail={errorMessage(feedQuery.error)}/>
          : homeIdeas.length ? renderFeed(homeIdeas)
          : <EmptyState title="まだアイデアがありません" detail="最初のアイデアを投稿して、仲間を集めましょう。"/>}
      </>);
}
