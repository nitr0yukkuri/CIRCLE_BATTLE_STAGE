"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/components/shared";
import { teamsApi } from "@/lib/api/teams";

export function FinalTeamSummary({ teamId, active }: { teamId: string; active: boolean }) {
  const client = useQueryClient();
  const summaryKey = ["teams", teamId, "final-summary"];
  const consentKey = ["teams", teamId, "ai-consent"];
  const summary = useQuery({
    queryKey: summaryKey, queryFn: () => teamsApi.finalSummary(teamId),
    refetchInterval: query => query.state.data?.status === "pending" ? 5000 : false,
  });
  const consent = useQuery({
    queryKey: consentKey, queryFn: () => teamsApi.teamAIConsent(teamId),
    enabled: active && summary.data?.status !== "ready",
  });
  const changeConsent = useMutation({
    mutationFn: (value: boolean) => teamsApi.setTeamAIConsent(teamId, value),
    onSuccess: () => { void client.invalidateQueries({ queryKey: consentKey }); },
  });
  const generate = useMutation({
    mutationFn: () => teamsApi.createFinalSummary(teamId),
    onSuccess: data => { client.setQueryData(summaryKey, data); },
    onError: () => { void client.invalidateQueries({ queryKey: summaryKey }); },
    retry: false,
  });
  const ready = summary.data?.status === "ready";
  return <section className="final-team-summary">
    <h3>AIによる最終要約</h3>
    {summary.isPending && <p className="muted-copy">読み込み中…</p>}
    {summary.error && <p role="alert" className="auth-error">{errorMessage(summary.error)}</p>}
    {ready ? <article className="summary-card">
      <p className="final-summary-text">{summary.data?.text}</p>
    </article> : active && summary.isSuccess && <>
      <p className="muted-copy">必要なときに一度だけ、決定事項と未決事項を整理します。議論の一部を外部AI（Gemini または Groq）に送信します。</p>
      <label className="summary-consent">
        <input type="checkbox" checked={consent.data?.consent ?? false}
          disabled={!consent.data || changeConsent.isPending || generate.isPending}
          onChange={event => changeConsent.mutate(event.target.checked)}/>
        自分の同意を登録する
      </label>
      {consent.data && !consent.data.all_consented && <p className="muted-copy">生成には参加メンバー全員の同意が必要です。</p>}
      {consent.error && <p role="alert" className="auth-error">{errorMessage(consent.error)}</p>}
      {changeConsent.error && <p role="alert" className="auth-error">{errorMessage(changeConsent.error)}</p>}
      <button type="button" className="summary-generate"
        disabled={!consent.data?.all_consented || changeConsent.isPending || generate.isPending || summary.data?.status === "pending"}
        onClick={() => generate.mutate()}>
        {generate.isPending || summary.data?.status === "pending" ? "要約を生成中…" : "最終要約を作成"}
      </button>
      {generate.error && <p role="alert" className="auth-error">{errorMessage(generate.error)}</p>}
    </>}
    {!active && !ready && summary.isSuccess && <p className="muted-copy">最終要約はありません。</p>}
  </section>;
}
