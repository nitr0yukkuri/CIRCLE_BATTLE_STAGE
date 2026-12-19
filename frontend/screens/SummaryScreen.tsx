"use client";

import { Icon } from "@/components/shared";
import { DecisionHistory } from "@/components/DecisionHistory";
import { FinalTeamSummary } from "@/components/FinalTeamSummary";
import type { ConnectedPageState } from "@/screens/useConnectedPage";
import { useIsFetching, useQueryClient } from "@tanstack/react-query";

export function SummaryScreen({ state }: { state: Pick<ConnectedPageState, "selectedTeamId" | "teamDetail" | "navigate"> }) {
  const { selectedTeamId, teamDetail, navigate } = state;
  const queryClient = useQueryClient();
  const refreshing = useIsFetching({ queryKey: ["teams", selectedTeamId, "decisions"] }) > 0;

  return <div className="summary-screen">
    <div className="summary-heading">
      <span className="summary-spark"><Icon name="spark" size={24}/></span>
      <h2>アイデアのまとめ</h2>
      <button className="summary-refresh" disabled={refreshing || !selectedTeamId} onClick={() => {
        void queryClient.invalidateQueries({ queryKey: ["teams", selectedTeamId, "decisions"] });
      }}><Icon name="refresh" size={14}/>{refreshing ? "更新中…" : "まとめを更新"}</button>
    </div>
    {selectedTeamId && <DecisionHistory teamId={selectedTeamId} canRemove={teamDetail.data?.can_remove_decisions === true}
      onOpenMessage={messageId => navigate("talk", { team: selectedTeamId, message: messageId }, true)}/>}
    {selectedTeamId && <FinalTeamSummary teamId={selectedTeamId} active={teamDetail.data?.status === "active"}
      canGenerate={teamDetail.data?.can_generate_final_summary === true}/>}
  </div>;
}
