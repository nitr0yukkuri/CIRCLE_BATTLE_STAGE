"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { errorMessage, Icon } from "@/components/shared";
import { teamsApi } from "@/lib/api/teams";
import type { TeamDetail } from "@/lib/contracts";

export function TeamLeave({ team, myPublicId, onDone }: {
  team: TeamDetail; myPublicId: string; onDone: (deleted: boolean) => void;
}) {
  const client = useQueryClient();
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
    <button type="button" className={`metric-button owner-post-action ${deleting ? "delete-post-action" : ""}`} disabled={action.isPending}
      onClick={() => {
        const message = deleting
          ? "グループを削除しますか？\nアイデアも削除され、全員がグループを閲覧できなくなります。"
          : "このグループから退出しますか？";
        if (window.confirm(message)) action.mutate();
      }}>
      <Icon name={deleting ? "trash" : "logOut"} size={17}/>
      {action.isPending ? "処理中…" : deleting ? "グループを削除" : "グループから退出"}
    </button>
    {action.error && <p role="alert" className="auth-error">{errorMessage(action.error)}</p>}
  </section>;
}
