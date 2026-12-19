"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { errorMessage, Icon } from "@/components/shared";
import { teamsApi } from "@/lib/api/teams";
import { pollingDelay } from "@/lib/query-polling";

export function DecisionHistory({ teamId, canRemove, onOpenMessage }: {
  teamId: string; canRemove: boolean; onOpenMessage: (messageId: string) => void;
}) {
  const queryClient = useQueryClient();
  const queryKey = ["teams", teamId, "decisions"];
  const decisions = useQuery({
    queryKey, queryFn: () => teamsApi.teamDecisions(teamId),
    enabled: Boolean(teamId), refetchInterval: query => pollingDelay(query.state.error, 60_000),
  });
  const remove = useMutation({
    mutationFn: teamsApi.removeTeamDecision,
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey }); },
  });
  const decided = decisions.data?.filter(item => item.status === "decided") ?? [];

  return <section className="decision-history" aria-labelledby="decision-history-title">
    <h3 id="decision-history-title">決定事項</h3>
    <p className="muted-copy">決定事項の取り消しはアイデア投稿者が行えます。</p>
    {decisions.isPending && <p>決定事項を読み込んでいます…</p>}
    {decisions.error && <p role="alert" className="auth-error">{errorMessage(decisions.error)}</p>}
    {decisions.isSuccess && !decided.length && <p className="muted-copy">決定事項はまだありません。</p>}
    {decided.map(item => <article className={`summary-card decision-item ${canRemove ? "decision-item-removable" : ""}`} key={item.id}>
      <h4>{item.source_message_id ? <button type="button" className="decision-open-message"
        aria-label={`「${item.title}」の発言をトークで表示`}
        onClick={() => { if (item.source_message_id) onOpenMessage(item.source_message_id); }}>{item.title}</button> : item.title}</h4>
      {canRemove && <button className="decision-delete-button delete-post-action" type="button" disabled={remove.isPending}
        aria-label={remove.isPending && remove.variables === item.id ? "決定を取り消し中" : "決定を取り消す"}
        title="決定を取り消す"
        onClick={() => {
          if (window.confirm(`「${item.title}」をまとめから取り消しますか？`)) {
            remove.mutate(item.id);
          }
        }}><Icon name="trash" size={17}/></button>}
      <small>{item.author_name} · {new Date(item.created_at).toLocaleDateString("ja-JP", { timeZone: "Asia/Tokyo" })}</small>
    </article>)}
    {remove.error && <p role="alert" className="auth-error">{errorMessage(remove.error)}</p>}
  </section>;
}
