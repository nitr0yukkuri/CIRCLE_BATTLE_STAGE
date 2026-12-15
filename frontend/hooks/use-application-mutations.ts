"use client";

import { errorMessage } from "@/components/core";
import { applicationsApi } from "@/lib/api/applications";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export function useApplicationMutations({ navigate, notify }: { navigate: (page: "talk", params: { team: string }) => void; notify: (message: string) => void }) {
  const queryClient = useQueryClient();
  const invalidateApplications = () => queryClient.invalidateQueries({ queryKey: ["ideas"], predicate: query => query.queryKey[2] === "applications" });
  const invalidateIdeas = () => queryClient.invalidateQueries({ queryKey: ["ideas"] });
  const applyMutation = useMutation({
    mutationFn: (ideaId: string) => applicationsApi.apply(ideaId, "一緒に作りたいです。参加を希望します。"),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["applications", "mine"] }); notify("参加申請を送りました"); },
    onError: error => notify(errorMessage(error)),
  });
  const withdrawApplicationMutation = useMutation({
    mutationFn: (applicationId: string) => applicationsApi.withdrawApplication(applicationId),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["applications", "mine"] }); notify("参加申請を取り消しました"); },
    onError: error => notify(errorMessage(error)),
  });
  const approveApplicationMutation = useMutation({
    mutationFn: (applicationId: string) => applicationsApi.approveApplication(applicationId),
    onSuccess: async team => { await Promise.all([invalidateApplications(), queryClient.invalidateQueries({ queryKey: ["teams"] }), invalidateIdeas()]); notify("参加申請を承認しました"); navigate("talk", { team: team.id }); },
    onError: error => notify(errorMessage(error)),
  });
  const rejectApplicationMutation = useMutation({ mutationFn: (applicationId: string) => applicationsApi.rejectApplication(applicationId), onSuccess: invalidateApplications, onError: error => notify(errorMessage(error)) });
  return { applyMutation, withdrawApplicationMutation, approveApplicationMutation, rejectApplicationMutation };
}
