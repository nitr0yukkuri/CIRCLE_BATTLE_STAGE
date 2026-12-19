"use client";

import { EmptyState,GroupRow,LoadErrorState,LoadingState,SearchBox } from "@/components/shared";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function GroupsScreen({ state }: { state: Pick<ConnectedPageState, "isAuthenticated" | "groupQuery" | "teams" | "notifications" | "openTeam"> }) {
  const { isAuthenticated, groupQuery, teams, notifications, openTeam } = state;
  const unreadTeamIds = new Set((notifications.data?.items ?? [])
    .filter(item => item.kind === "chat_message" && item.reference_type === "team" && item.reference_id && !item.read_at)
    .map(item => item.reference_id as string));
  const visibleTeams = (teams.data ?? []).filter(team => team.idea_title.toLowerCase().includes(groupQuery.toLowerCase()));
  if (!isAuthenticated) return <EmptyState title="グループを見るにはログインしてください" detail="参加したチームのトークがここに表示されます。"/>;
  if (teams.isLoadingError) return <LoadErrorState title="グループを読み込めませんでした" error={teams.error} onRetry={() => void teams.refetch()} retrying={teams.isFetching}/>;
  if (teams.isPending) return <LoadingState>グループを読み込んでいます…</LoadingState>;
  return <>
    {teams.isRefetchError && <LoadErrorState title="グループの最新情報を取得できませんでした" error={teams.error} onRetry={() => void teams.refetch()} retrying={teams.isFetching}/>}
    {visibleTeams.map(team => <GroupRow key={team.id} team={team} hasUnread={unreadTeamIds.has(team.id)} onOpen={() => openTeam(team.id)}/>)}
    {!teams.data?.length && !teams.isError && <EmptyState title="参加中のチームはありません" detail="アイデアの「一緒に作りたい」から参加申請できます。"/>}
    {Boolean(teams.data?.length) && !visibleTeams.length && <EmptyState title="グループが見つかりません" detail="検索語を変更してください。"/>}
  </>;
}

export function GroupSearchControl({ state }: { state: Pick<ConnectedPageState, "groupQuery" | "setGroupQuery"> }) {
  const { groupQuery, setGroupQuery } = state;
  return <div className="group-fixed-controls"><SearchBox value={groupQuery} onChange={setGroupQuery} placeholder="グループを検索"/></div>;
}
