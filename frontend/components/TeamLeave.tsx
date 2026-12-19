"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { errorMessage } from "@/components/shared";
import { teamsApi } from "@/lib/api/teams";
import type { TeamDetail } from "@/lib/contracts";

export function TeamLeave({ team, myPublicId, onDone }: {
  team: TeamDetail; myPublicId: string; onDone: (deleted: boolean) => void;
}) {
  const client = useQueryClient();
  const [confirm, setConfirm] = useState(false);
  const deleting = team.can_delete_team;
  const action = useMutation({
    mutationFn: () => deleting ? teamsApi.deleteTeam(team.id) : teamsApi.leaveTeam(team.id),
    onSuccess: () => {
      onDone(deleting);
      client.removeQueries({ queryKey: ["teams", team.id] });
      void client.invalidateQueries({ queryKey: ["teams"] });
      if (deleting) void client.invalidateQueries({ queryKey: ["ideas"] });
    },
    retry: false,
  });
  if (!myPublicId || (!deleting && team.status !== "active")) return null;
  return <section className="team-leave">
    {confirm ? <>
      <p>{deleting
        ? "グループを削除しますか？ アイデアも削除され、全員がグループを閲覧できなくなります。"
        : "このグループから退出しますか？"}</p>
      <div className="decision-actions">
        <button type="button" disabled={action.isPending} onClick={() => action.mutate()}>
          {action.isPending ? "処理中…" : deleting ? "削除を確定" : "退出を確定"}
        </button>
        <button type="button" disabled={action.isPending} onClick={() => { setConfirm(false); action.reset(); }}>戻る</button>
      </div>
      {action.error && <p role="alert" className="auth-error">{errorMessage(action.error)}</p>}
    </> : <button type="button" className="text-link" onClick={() => setConfirm(true)}>
      {deleting ? "グループを削除" : "グループを退出する"}
    </button>}
  </section>;
}
