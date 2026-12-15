"use client";

import { errorMessage } from "@/components/core";
import { notificationsApi } from "@/lib/api/notifications";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export function useNotificationMutations({ navigate, notify }: { navigate: (page: "talk", params: { team: string }) => void; notify: (message: string) => void }) {
  const queryClient = useQueryClient();
  const invitationMutation = useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) => notificationsApi.respondToInvitation(id, accept),
    onSuccess: (team, variables) => { void queryClient.invalidateQueries({ queryKey: ["invitations"] }); void queryClient.invalidateQueries({ queryKey: ["teams"] }); if (variables.accept) { navigate("talk", { team: team.id }); notify("招待を承認しました"); } else notify("招待を辞退しました"); },
    onError: error => notify(errorMessage(error)),
  });
  const notificationReadMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.markNotificationRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
    onError: error => notify(errorMessage(error)),
  });
  return { invitationMutation, notificationReadMutation };
}
