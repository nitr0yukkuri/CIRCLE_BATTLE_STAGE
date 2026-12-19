"use client";

import { ApplicationCollection,EmptyState,LoadErrorState } from "@/components/shared";
import { useSentProposalInvitations } from "@/hooks/use-sent-proposal-invitations";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function ApplicationsScreen({ state }: { state: Pick<ConnectedPageState, "isAuthenticated" | "authReady" | "applications" | "withdrawApplicationMutation" | "cancelProposalInvitationMutation" | "openIdeaById"> }) {
  const { isAuthenticated, authReady, applications, withdrawApplicationMutation, cancelProposalInvitationMutation, openIdeaById } = state;
  const sentInvitations = useSentProposalInvitations(isAuthenticated && authReady);
  const loading = applications.isPending || sentInvitations.isPending;
  const hasError = Boolean(applications.error || sentInvitations.error);
  const hasItems = Boolean(applications.data?.some(item => item.status === "pending") || sentInvitations.invitations.length);

  return ((isAuthenticated ? <>
    {hasError && <LoadErrorState title="申請を読み込めませんでした" error={applications.error ?? sentInvitations.error} onRetry={() => {
      if (applications.error) void applications.refetch();
      sentInvitations.retry();
    }} retrying={applications.isFetching}/>}
    {(!hasError || hasItems) && <ApplicationCollection loading={loading} applications={applications.data ?? []}
    sentInvitations={sentInvitations.invitations} onOpen={openIdeaById}
    onWithdraw={id => withdrawApplicationMutation.mutate(id)}
    onCancelInvitation={(ideaId, targetId) => cancelProposalInvitationMutation.mutate({ ideaId, targetId })}/>}
    </>
    : <EmptyState title="保留中の申請を見るにはログインしてください" detail="ログイン後に申請の確認や取り消しができます。"/>));
}
