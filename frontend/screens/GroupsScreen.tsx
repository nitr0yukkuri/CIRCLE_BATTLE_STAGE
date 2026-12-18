"use client";

import { EmptyState,GroupRow,SearchBox } from "@/components/shared";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function GroupsScreen({ state }: { state: Pick<ConnectedPageState, "isAuthenticated" | "groupQuery" | "teams" | "notifications" | "openTeam"> }) {
  const { isAuthenticated, groupQuery, teams, notifications, openTeam } = state;
  const unreadTeamIds = new Set((notifications.data?.items ?? [])
    .filter(item => item.kind === "chat_message" && item.reference_type === "team" && item.reference_id && !item.read_at)
    .map(item => item.reference_id as string));
  return (<>{!isAuthenticated && <EmptyState title="グループを見るにはログインしてください" detail="参加したチームのトークがここに表示されます。"/>}{isAuthenticated && (teams.data ?? []).filter(team => team.idea_title.toLowerCase().includes(groupQuery.toLowerCase())).map(team => <GroupRow key={team.id} team={team} hasUnread={unreadTeamIds.has(team.id)} onOpen={() => openTeam(team.id)}/>)}{isAuthenticated && teams.isFetched && !teams.data?.length && <EmptyState title="参加中のチームはありません" detail="アイデアの「一緒に作りたい」から参加申請できます。"/>}</>);
}

export function GroupSearchControl({ state }: { state: Pick<ConnectedPageState, "groupQuery" | "setGroupQuery"> }) {
  const { groupQuery, setGroupQuery } = state;
  return <div className="group-fixed-controls"><SearchBox value={groupQuery} onChange={setGroupQuery} placeholder="グループを検索"/></div>;
}
