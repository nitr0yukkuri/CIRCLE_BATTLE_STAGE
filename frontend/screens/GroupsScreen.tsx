"use client";

import { EmptyState,GroupRow,SearchBox } from "@/components/shared";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function GroupsScreen({ state }: { state: Pick<ConnectedPageState, "isAuthenticated" | "groupQuery" | "setGroupQuery" | "teams" | "openTeam"> }) {
  const { isAuthenticated, groupQuery, setGroupQuery, teams, openTeam } = state;
  return (<><SearchBox className="group-search" value={groupQuery} onChange={setGroupQuery} placeholder="グループを検索"/>{!isAuthenticated && <EmptyState title="グループを見るにはログインしてください" detail="参加したチームのトークがここに表示されます。"/>}{(teams.data ?? []).filter(team => team.idea_title.toLowerCase().includes(groupQuery.toLowerCase())).map(team => <GroupRow key={team.id} team={team} onOpen={() => openTeam(team.id)}/>)}{isAuthenticated && teams.isFetched && !teams.data?.length && <EmptyState title="参加中のチームはありません" detail="アイデアの「一緒に作りたい」から参加申請できます。"/>}</>);
}
