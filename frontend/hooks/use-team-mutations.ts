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
    onSuccess: () => { setChatInput(""); void queryClient.invalidateQueries({ queryKey: ["teams", selectedTeamId, "messages"] }); },
    onError: error => notify(errorMessage(error)),
  });
  const summaryMutation = useMutation({ mutationFn: ({ teamId, title }: { teamId: string; title: string }) => teamsApi.summarizeTeam(teamId, title) });
  const summaryConsentMutation = useMutation({
    mutationFn: ({ teamId, consent }: { teamId: string; consent: boolean }) => teamsApi.setTeamSummaryConsent(teamId, consent),
    onSuccess: (_result, { consent }) => notify(consent ? "AIによるまとめに同意しました" : "同意を取り消しました"),
    onError: error => notify(errorMessage(error)),
  });
  return { messageMutation, summaryMutation, summaryConsentMutation };
}
