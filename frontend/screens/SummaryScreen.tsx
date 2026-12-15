"use client";

import { Icon,errorMessage } from "@/components/shared";
import { ApiError } from "@/lib/api";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function SummaryScreen({ state }: { state: Pick<ConnectedPageState, "selectedTeamId" | "teamDetail" | "summaryMutation" | "summaryConsentMutation" | "teamName"> }) {
  const { selectedTeamId, teamDetail, summaryMutation, summaryConsentMutation, teamName } = state;
  return (<div className="summary-screen">
        <div className="summary-heading"><span className="summary-spark"><Icon name="spark" size={20}/></span><div><h2>アイデアのまとめ</h2><p>トークの内容を整理します</p></div></div>
        {summaryMutation.data?.fallback && summaryMutation.variables?.teamId === selectedTeamId && <p className="muted-copy">今はまとめを生成できません。</p>}
        {summaryMutation.data && !summaryMutation.data.fallback && summaryMutation.variables?.teamId === selectedTeamId && <>
          <div className="summary-card"><p className="summary-text">{summaryMutation.data.result.text}</p></div>
          {summaryMutation.data.result.suggestions.length > 0 && <div className="summary-card"><h3>次に確認すること</h3><ul>
            {summaryMutation.data.result.suggestions.map((item, index) => <li key={index}>{item}</li>)}
          </ul></div>}
        </>}
        {summaryMutation.error && summaryMutation.variables?.teamId === selectedTeamId && <p className="auth-error" role="alert">
          {summaryMutation.error instanceof ApiError && summaryMutation.error.status === 409 ? "まとめを作るには、チームメンバー全員の同意が必要です。" : errorMessage(summaryMutation.error)}
        </p>}
        {teamDetail.data && <div className="summary-card">
          <p>まとめの生成には、トークの内容をAIに送ることへの同意が必要です。</p>
          <div className="summary-consent-actions">
            <button className="text-link" disabled={summaryConsentMutation.isPending} onClick={() => summaryConsentMutation.mutate({ teamId: selectedTeamId, consent: true })}>同意する</button>
            <button className="text-link" disabled={summaryConsentMutation.isPending} onClick={() => summaryConsentMutation.mutate({ teamId: selectedTeamId, consent: false })}>同意を取り消す</button>
          </div>
        </div>}
        <button className="summary-refresh" disabled={summaryMutation.isPending || !teamDetail.data}
          onClick={() => summaryMutation.mutate({ teamId: selectedTeamId, title: teamName })}>
          <Icon name="refresh" size={14}/>{summaryMutation.isPending ? "まとめを作成中…" : "まとめを更新"}
        </button>
      </div>);
}
