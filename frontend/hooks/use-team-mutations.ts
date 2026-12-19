"use client";

import { errorMessage } from "@/components/core";
import { teamsApi } from "@/lib/api/teams";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Dispatch, SetStateAction } from "react";

export function useTeamMutations({ selectedTeamId, setChatInput, notify }: {
  selectedTeamId: string; setChatInput: Dispatch<SetStateAction<string>>; notify: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const messageMutation = useMutation({
    mutationFn: (body: string) => teamsApi.sendTeamMessage(selectedTeamId, body, crypto.randomUUID()),
    onSuccess: () => {
      setChatInput("");
      void queryClient.invalidateQueries({ queryKey: ["teams", selectedTeamId, "messages"] });
      void queryClient.invalidateQueries({ queryKey: ["teams", selectedTeamId, "decisions"] });
      void queryClient.invalidateQueries({ queryKey: ["teams", "mine"] });
    },
    onError: error => notify(errorMessage(error)),
  });
  return { messageMutation };
}
