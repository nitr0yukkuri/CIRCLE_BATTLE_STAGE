"use client";

import { errorMessage } from "@/components/core";
import { proposalsApi } from "@/lib/api/proposals";
import { proposalRepliesQuery } from "@/lib/queries/ideas";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { Dispatch, SetStateAction } from "react";

export function useProposalMutations({ selectedIdeaId, setReply, setReplyingTo, setReplyMention, notify }: {
  selectedIdeaId: string; setReply: Dispatch<SetStateAction<string>>; setReplyingTo: Dispatch<SetStateAction<string>>;
  setReplyMention: Dispatch<SetStateAction<string>>; notify: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const proposalMutation = useMutation({
    mutationFn: ({ ideaId, body, proposalId }: { ideaId: string; body: string; proposalId: string }) => proposalId ? proposalsApi.createProposalReply(proposalId, body) : proposalsApi.createProposal(ideaId, body),
    onSuccess: async (_result, { proposalId }) => {
      setReply(""); setReplyingTo(""); setReplyMention("");
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["ideas"] }), ...(proposalId ? [queryClient.invalidateQueries({ queryKey: proposalRepliesQuery(proposalId).queryKey })] : [])]);
      notify("返信を投稿しました");
    },
    onError: error => notify(errorMessage(error)),
  });
  const adoptMutation = useMutation({ mutationFn: (proposalId: string) => proposalsApi.adoptProposal(proposalId), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ideas", selectedIdeaId, "proposals"] }), onError: error => notify(errorMessage(error)) });
  return { proposalMutation, adoptMutation };
}
