"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { errorMessage, Icon } from "@/components/shared";
import { teamsApi } from "@/lib/api/teams";
import { pollingDelay } from "@/lib/query-polling";

export function FinalTeamSummary({ teamId, active, canGenerate }: { teamId: string; active: boolean; canGenerate: boolean }) {
  const client = useQueryClient();
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const summaryKey = ["teams", teamId, "final-summary"];
  const summary = useQuery({
    queryKey: summaryKey, queryFn: () => teamsApi.finalSummary(teamId),
    refetchInterval: query => query.state.data?.status === "pending" ? pollingDelay(query.state.error, 15_000) : false,
  });
  const generate = useMutation({
    mutationFn: () => teamsApi.createFinalSummary(teamId),
    onSuccess: data => { client.setQueryData(summaryKey, data); },
    onError: () => { void client.invalidateQueries({ queryKey: summaryKey }); },
    retry: false,
  });
  const hasSummary = Boolean(summary.data?.text);
  const pending = summary.data?.status === "pending";
  const startedAt = summary.data?.started_at;
  const canRetry = pending && startedAt != null && summary.dataUpdatedAt - Date.parse(startedAt) >= 180_000;
  const generating = generate.isPending || (pending && !canRetry);
  async function copySummary() {
    try {
      await navigator.clipboard.writeText(summary.data?.text ?? "");
      setCopyStatus("copied");
      window.setTimeout(() => setCopyStatus("idle"), 1600);
    } catch {
      setCopyStatus("failed");
      window.setTimeout(() => setCopyStatus("idle"), 2200);
    }
  }
  return <section className="final-team-summary">
    <h3>AIによる最終要約</h3>
    {summary.isPending && <p className="muted-copy">読み込み中…</p>}
    {summary.error && <p role="alert" className="auth-error">{errorMessage(summary.error)}</p>}
    {active && summary.isSuccess && canGenerate && <p className="muted-copy">必要なときに決定事項と未決事項を整理できます。作成時に議論の一部を外部AI（Gemini または Groq）に送信します。</p>}
    {active && summary.isSuccess && !canGenerate && <p className="muted-copy">最終要約はアイデア投稿者が作成・更新できます。</p>}
    {hasSummary && <article className="summary-card final-summary-card">
      <button type="button" className={`summary-copy-button ${copyStatus === "copied" ? "is-copied" : ""}`}
        aria-label={copyStatus === "copied" ? "コピーしました" : copyStatus === "failed" ? "コピーに失敗しました" : "要約をコピー"}
        title={copyStatus === "copied" ? "コピーしました" : copyStatus === "failed" ? "コピーに失敗しました" : "要約をコピー"}
        onClick={() => void copySummary()}>
        <Icon name={copyStatus === "copied" ? "check" : "copy"} size={17}/>
      </button>
      <p className="final-summary-text">{summary.data?.text}</p>
    </article>}
    {active && summary.isSuccess && canGenerate && <>
      <button type="button" className="primary-button summary-generate"
        disabled={generating}
        onClick={() => {
          generate.reset();
          if (window.confirm(`トークの一部を外部AIに送信して要約を${hasSummary ? "更新" : "作成"}しますか？`)) {
            generate.mutate();
          }
        }}>
        {generating ? "要約を生成中…" : canRetry ? "要約を再試行" : hasSummary ? "最終要約を更新" : "最終要約を作成"}
      </button>
    </>}
    {generate.error && <p role="alert" className="auth-error">{errorMessage(generate.error)}</p>}
    {!active && !hasSummary && summary.isSuccess && <p className="muted-copy">最終要約はありません。</p>}
  </section>;
}
