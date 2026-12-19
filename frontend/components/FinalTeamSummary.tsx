"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/components/shared";
import { teamsApi } from "@/lib/api/teams";

export function FinalTeamSummary({ teamId, active, canGenerate }: { teamId: string; active: boolean; canGenerate: boolean }) {
  const client = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const summaryKey = ["teams", teamId, "final-summary"];
  const summary = useQuery({
    queryKey: summaryKey, queryFn: () => teamsApi.finalSummary(teamId),
    refetchInterval: query => query.state.data?.status === "pending" ? 5000 : false,
  });
  const generate = useMutation({
    mutationFn: () => teamsApi.createFinalSummary(teamId),
    onSuccess: data => { setConfirming(false); client.setQueryData(summaryKey, data); },
    onError: () => { setConfirming(false); void client.invalidateQueries({ queryKey: summaryKey }); },
    retry: false,
  });
  const hasSummary = Boolean(summary.data?.text);
  const pending = summary.data?.status === "pending";
  const startedAt = summary.data?.started_at;
  const canRetry = pending && startedAt != null && summary.dataUpdatedAt - Date.parse(startedAt) >= 180_000;
  const generating = generate.isPending || (pending && !canRetry);
  return <section className="final-team-summary">
    <h3>AIによる最終要約</h3>
    {summary.isPending && <p className="muted-copy">読み込み中…</p>}
    {summary.error && <p role="alert" className="auth-error">{errorMessage(summary.error)}</p>}
    {hasSummary && <article className="summary-card">
      <p className="final-summary-text">{summary.data?.text}</p>
    </article>}
    {active && summary.isSuccess && canGenerate && <>
      <p className="muted-copy">必要なときに決定事項と未決事項を整理できます。作成時に議論の一部を外部AI（Gemini または Groq）に送信します。</p>
      {confirming ? <div className="decision-actions">
        <span>トークの一部を外部AIに送信して要約を{hasSummary ? "更新" : "作成"}しますか？</span>
        <button type="button" disabled={generating} onClick={() => generate.mutate()}>
          {generating ? "要約を生成中…" : hasSummary ? "送信して更新" : "送信して作成"}
        </button>
        <button type="button" disabled={generating} onClick={() => setConfirming(false)}>戻る</button>
      </div> : <button type="button" className="primary-button summary-generate"
        disabled={generating}
        onClick={() => { generate.reset(); setConfirming(true); }}>
        {generating ? "要約を生成中…" : canRetry ? "要約を再試行" : hasSummary ? "最終要約を更新" : "最終要約を作成"}
      </button>}
    </>}
    {generate.error && <p role="alert" className="auth-error">{errorMessage(generate.error)}</p>}
    {active && summary.isSuccess && !canGenerate && <p className="muted-copy">最終要約は参加中のアイデア投稿者が作成・更新できます。</p>}
    {!active && !hasSummary && summary.isSuccess && <p className="muted-copy">最終要約はありません。</p>}
  </section>;
}
