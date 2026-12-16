"use client";

import { errorMessage } from "@/components/core";
import { notificationsApi } from "@/lib/api/notifications";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export function useNotificationMutations({ notify }: { notify: (message: string) => void }) {
  const queryClient = useQueryClient();
  const invitationMutation = useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) => notificationsApi.respondToInvitation(id, accept),
    onSuccess: (_team, variables) => { void queryClient.invalidateQueries({ queryKey: ["invitations"] }); void queryClient.invalidateQueries({ queryKey: ["teams"] }); if (variables.accept) notify("招待を承認しました"); else notify("招待を辞退しました"); },
    onError: error => notify(errorMessage(error)),
  });
  const notificationReadMutation = useMutation({
    mutationFn: (id: string) => notificationsApi.markNotificationRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
    onError: error => notify(errorMessage(error)),
  });
  const chatNotificationsReadMutation = useMutation({
    mutationFn: (ids: string[]) => Promise.all(ids.map(id => notificationsApi.markNotificationRead(id))),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
    onError: error => notify(errorMessage(error)),
  });
  return { invitationMutation, notificationReadMutation, chatNotificationsReadMutation };
}
