"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/components/shared";
import { teamsApi } from "@/lib/api/teams";
import type { TeamDetail } from "@/lib/contracts";

export function TeamLeave({ team, myPublicId, onLeft }: {
  team: TeamDetail; myPublicId: string; onLeft: () => void;
}) {
  const client = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const [nextLeader, setNextLeader] = useState("");
  const leader = team.leader_public_id === myPublicId;
  const others = team.members.filter(member => member.public_id !== myPublicId);
  const leave = useMutation({
    mutationFn: () => teamsApi.leaveTeam(team.id, leader && others.length ? nextLeader : undefined),
    onSuccess: () => {
      onLeft();
      client.removeQueries({ queryKey: ["teams", team.id] });
      void client.invalidateQueries({ queryKey: ["teams", "mine"] });
    },
    retry: false,
  });
  if (team.status !== "active" || !myPublicId) return null;
  return <section className="team-leave">
    {confirm ? <>
      <p>{leader && !others.length ? "最後のメンバーが退出するとグループは終了します。" : "このグループから退出しますか？"}</p>
      {leader && others.length > 0 && <label>次のリーダー
        <select value={nextLeader} onChange={event => setNextLeader(event.target.value)}>
          <option value="">メンバーを選択</option>
          {others.map(member => <option key={member.public_id} value={member.public_id}>{member.anonymous_name}</option>)}
        </select>
      </label>}
      <div className="decision-actions">
        <button type="button" disabled={leave.isPending || (leader && others.length > 0 && !nextLeader)}
          onClick={() => leave.mutate()}>{leave.isPending ? "退出中…" : "退出を確定"}</button>
        <button type="button" disabled={leave.isPending} onClick={() => { setConfirm(false); leave.reset(); }}>戻る</button>
      </div>
      {leave.error && <p role="alert" className="auth-error">{errorMessage(leave.error)}</p>}
    </> : <button type="button" className="text-link" onClick={() => setConfirm(true)}>グループを退出する</button>}
  </section>;
}
