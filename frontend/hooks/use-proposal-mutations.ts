"use client";

import { errorMessage } from "@/components/core";
import { proposalsApi } from "@/lib/api/proposals";
import { proposalRepliesQuery, proposalsQuery } from "@/lib/queries/ideas";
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
  const deleteProposalMutation = useMutation({
    mutationFn: ({ proposalId }: { ideaId: string; proposalId: string }) => proposalsApi.deleteProposal(proposalId),
    onSuccess: async (_result, { ideaId, proposalId }) => {
      setReplyingTo(current => current === proposalId ? "" : current);
      const { queryKey } = proposalsQuery(ideaId);
      await queryClient.cancelQueries({ queryKey, exact: true });
      queryClient.setQueryData(queryKey, current => current?.filter(proposal => proposal.id !== proposalId));
      await queryClient.invalidateQueries({ queryKey: ["ideas"] });
      notify("返信を削除しました");
    },
    onError: error => notify(errorMessage(error)),
  });
  const adoptMutation = useMutation({
    mutationFn: (proposalId: string) => proposalsApi.adoptProposal(proposalId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ideas", selectedIdeaId, "proposals"] }),
    onError: error => notify(errorMessage(error)),
  });
  const sendProposalInvitationMutation = useMutation({
    mutationFn: ({ ideaId, targetId, message }: { ideaId: string; targetId: string; message: string }) =>
      proposalsApi.inviteProposalTarget(ideaId, targetId, message),
    onSuccess: async (_result, { ideaId }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["ideas", ideaId, "proposal-invitations"] }),
        queryClient.invalidateQueries({ queryKey: ["invitations"] }),
        queryClient.invalidateQueries({ queryKey: ["notifications"] }),
      ]);
      notify("招待を送りました");
    },
    onError: error => notify(errorMessage(error)),
  });
  const cancelProposalInvitationMutation = useMutation({
    mutationFn: ({ ideaId, targetId }: { ideaId: string; targetId: string }) =>
      proposalsApi.cancelProposalInvitation(ideaId, targetId),
    onSuccess: async (_result, { ideaId }) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["ideas", ideaId, "proposal-invitations"] }),
        queryClient.invalidateQueries({ queryKey: ["invitations"] }),
        queryClient.invalidateQueries({ queryKey: ["notifications"] }),
      ]);
      notify("招待を取り消しました");
    },
    onError: error => notify(errorMessage(error)),
  });
  return { proposalMutation, deleteProposalMutation, adoptMutation, sendProposalInvitationMutation, cancelProposalInvitationMutation };
}
