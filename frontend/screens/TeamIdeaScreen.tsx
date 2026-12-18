"use client";

import { EmptyState,errorMessage,Icon,LoadingState,TagList } from "@/components/shared";
import { ideaDetailQuery } from "@/lib/queries/ideas";
import { TeamLeave } from "@/components/TeamLeave";
import type { ConnectedPageState } from "@/screens/useConnectedPage";
import { useQuery } from "@tanstack/react-query";

export function TeamIdeaScreen({ state }: { state: Pick<ConnectedPageState, "teamDetail" | "handleDeleteIdea" | "deleteIdeaMutation" | "me" | "navigate" | "notify"> }) {
  const { teamDetail, handleDeleteIdea, deleteIdeaMutation, me, navigate, notify } = state;
  const ideaId = teamDetail.data?.idea_id ?? "";
  const ideaQuery = useQuery(ideaDetailQuery(ideaId));

  if (teamDetail.isPending) return <LoadingState>アイデアを読み込んでいます…</LoadingState>;
  if (teamDetail.error || !teamDetail.data) {
    return <EmptyState title="アイデア詳細を表示できません" detail={errorMessage(teamDetail.error)}/>;
  }
  if (ideaQuery.isPending) return <LoadingState>アイデアを読み込んでいます…</LoadingState>;
  if (ideaQuery.error || !ideaQuery.data) {
    return <EmptyState title="アイデア詳細を表示できません" detail={errorMessage(ideaQuery.error)}/>;
  }

  const idea = ideaQuery.data;
  return <article className="team-idea-detail">
    <h1>{idea.title}</h1>
    <section className="team-idea-description">
      <h2>説明</h2>
      <p>{idea.description || "説明はありません。"}</p>
    </section>
    <section className="team-idea-tags">
      <h2>タグ</h2>
      {idea.tags.length ? <TagList tags={idea.tags}/> : <p>タグはありません。</p>}
    </section>
    {idea.can_delete && <button className="owner-post-action delete-post-action" type="button" disabled={deleteIdeaMutation.isPending}
      onClick={() => handleDeleteIdea(idea)}><Icon name="trash" size={17}/>アイデアを削除</button>}
    {me.data && <TeamLeave team={teamDetail.data} myPublicId={me.data.public_id} onLeft={() => {
      navigate("groups", {}, true);
      notify("グループを退出しました。");
    }}/>}
  </article>;
}
