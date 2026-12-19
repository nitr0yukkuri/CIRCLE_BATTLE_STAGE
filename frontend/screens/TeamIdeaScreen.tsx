"use client";

import { EmptyState,errorMessage,IdeaImageGallery,LoadingState,TagList } from "@/components/shared";
import { ideaDetailQuery } from "@/lib/queries/ideas";
import { TeamLeave } from "@/components/TeamLeave";
import type { ConnectedPageState } from "@/screens/useConnectedPage";
import { useQuery } from "@tanstack/react-query";

export function TeamIdeaScreen({ state }: { state: Pick<ConnectedPageState, "teamDetail" | "me" | "navigate" | "notify"> }) {
  const { teamDetail, me, navigate, notify } = state;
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
    {idea.background && <section className="team-idea-background">
      <b>背景・解決したいこと</b><p>{idea.background}</p>
    </section>}
    <IdeaImageGallery idea={idea}/>
    <section className="team-idea-tags">
      <h2>タグ</h2>
      {idea.tags.length ? <TagList tags={idea.tags}/> : <p>タグはありません。</p>}
    </section>
    {me.data && <TeamLeave team={teamDetail.data} myPublicId={me.data.public_id} onDone={(deleted) => {
      navigate("groups", {}, true);
      notify(deleted ? "グループを削除しました。" : "グループを退出しました。");
    }}/>}
  </article>;
}
