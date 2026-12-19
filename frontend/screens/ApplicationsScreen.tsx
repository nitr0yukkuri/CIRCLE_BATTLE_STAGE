"use client";

import { ApplicationCollection,EmptyState } from "@/components/shared";
import { useSentProposalInvitations } from "@/hooks/use-sent-proposal-invitations";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function ApplicationsScreen({ state }: { state: Pick<ConnectedPageState, "isAuthenticated" | "authReady" | "applications" | "withdrawApplicationMutation" | "cancelProposalInvitationMutation" | "openIdeaById"> }) {
  const { isAuthenticated, authReady, applications, withdrawApplicationMutation, cancelProposalInvitationMutation, openIdeaById } = state;
  const sentInvitations = useSentProposalInvitations(isAuthenticated && authReady);
  const loading = applications.isPending || sentInvitations.isPending;

  return ((isAuthenticated ? <ApplicationCollection loading={loading} applications={applications.data ?? []}
    sentInvitations={sentInvitations.invitations} onOpen={openIdeaById}
    onWithdraw={id => withdrawApplicationMutation.mutate(id)}
    onCancelInvitation={(ideaId, targetId) => cancelProposalInvitationMutation.mutate({ ideaId, targetId })}/>
    : <EmptyState title="保留中の申請を見るにはログインしてください" detail="ログイン後に申請の確認や取り消しができます。"/>));
}
