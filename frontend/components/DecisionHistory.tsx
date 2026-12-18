"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/components/shared";
import { teamsApi } from "@/lib/api/teams";

export function DecisionHistory({ teamId, canRemove }: {
  teamId: string; canRemove: boolean;
}) {
  const queryClient = useQueryClient();
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const queryKey = ["teams", teamId, "decisions"];
  const decisions = useQuery({
    queryKey, queryFn: () => teamsApi.teamDecisions(teamId),
    enabled: Boolean(teamId), refetchInterval: 15_000,
  });
  const remove = useMutation({
    mutationFn: teamsApi.removeTeamDecision,
    onSuccess: () => {
      setConfirmId(null);
      void queryClient.invalidateQueries({ queryKey });
    },
  });
  const decided = decisions.data?.filter(item => item.status === "decided") ?? [];

  return <section className="decision-history" aria-labelledby="decision-history-title">
    <h3 id="decision-history-title">決定事項</h3>
    <p className="muted-copy">決定事項の取り消しは、参加中のアイデア投稿者が行えます。</p>
    {decisions.isPending && <p>決定事項を読み込んでいます…</p>}
    {decisions.error && <p role="alert" className="auth-error">{errorMessage(decisions.error)}</p>}
    {decisions.isSuccess && !decided.length && <p className="muted-copy">決定事項はまだありません。</p>}
    {decided.map(item => <article className="summary-card decision-item" key={item.id}>
      <h4>{item.title}</h4>
      <small>{item.author_name} · {new Date(item.created_at).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" })}</small>
      <details><summary>{item.source_message_id ? "記録した発言を見る" : "内容を見る"}</summary><p>{item.body}</p></details>
      {canRemove && (confirmId === item.id ? <div className="decision-actions">
        <span>まとめから取り消しますか？</span>
        <button type="button" disabled={remove.isPending} onClick={() => remove.mutate(item.id)}>取り消す</button>
        <button type="button" disabled={remove.isPending} onClick={() => setConfirmId(null)}>戻る</button>
      </div> : <button className="text-link" type="button" onClick={() => { remove.reset(); setConfirmId(item.id); }}>決定を取り消す</button>)}
    </article>)}
    {remove.error && <p role="alert" className="auth-error">{errorMessage(remove.error)}</p>}
  </section>;
}
