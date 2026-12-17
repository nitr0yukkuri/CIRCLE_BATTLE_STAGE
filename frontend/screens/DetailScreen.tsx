"use client";

import { EmptyState,errorMessage,IdeaDetailView,ProposalThread,LoadingState } from "@/components/shared";
import type { ProposalInvitationViewState } from "@/components/detail";
import { proposalsApi } from "@/lib/api/proposals";
import type { ConnectedPageState } from "@/screens/useConnectedPage";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";

export function DetailScreen({ state }: { state: Pick<ConnectedPageState, "isAuthenticated" | "navigate" | "detailQuery" | "proposals" | "proposalItems" | "threadQueries" | "me" | "ownSkill" | "applications" | "applyMutation" | "withdrawApplicationMutation" | "adoptMutation" | "sendProposalInvitationMutation" | "cancelProposalInvitationMutation" | "startReply" | "handleLike" | "handleSave" | "handleEditIdea" | "handleDeleteIdea" | "handleJoin" | "activeIdea" | "replyColors" | "ownName" | "activeApplication"> }) {
  const { isAuthenticated, navigate, detailQuery, proposals, proposalItems, threadQueries, me, ownSkill, applications, applyMutation, withdrawApplicationMutation, adoptMutation, sendProposalInvitationMutation, cancelProposalInvitationMutation, startReply, handleLike, handleSave, handleEditIdea, handleDeleteIdea, handleJoin, activeIdea, replyColors, ownName, activeApplication } = state;
  const [invitationViews, setInvitationViews] = useState<Record<string, ProposalInvitationViewState>>({});
  const isIdeaOwner = Boolean(activeIdea && me.data?.public_id === activeIdea.author_public_id);
  const proposalInvitationsQuery = useQuery({
    queryKey: ["ideas", activeIdea?.id, "proposal-invitations"],
    queryFn: () => proposalsApi.proposalInvitations(activeIdea!.id),
    enabled: isIdeaOwner,
  });
  const invitationsForView = { ...invitationViews };
  for (const invitation of proposalInvitationsQuery.data ?? []) {
    invitationsForView[invitation.target_id] = {
      ...(invitationsForView[invitation.target_id] ?? { open: false, draft: "" }),
      sentMessage: invitation.message,
    };
  }
  const updateInvitationView = (proposalId: string, update: Partial<ProposalInvitationViewState>) => {
    setInvitationViews(current => ({
      ...current,
      [proposalId]: { ...(current[proposalId] ?? { open: false, draft: "" }), ...update },
    }));
  };
  return ((detailQuery.isPending ? <LoadingState>アイデアを読み込んでいます…</LoadingState>
        : activeIdea ? <>
          <IdeaDetailView idea={activeIdea} replyCount={proposals.data?.length ?? activeIdea.proposals}
            isOwner={me.data?.public_id === activeIdea.author_public_id} ownSkill={ownSkill}
            onOpenAuthor={() => navigate("userProfile", { user: activeIdea.author_public_id })}
            applicationStatus={activeApplication?.status} applicationPending={applyMutation.isPending || withdrawApplicationMutation.isPending || (isAuthenticated && applications.isPending)}
            onLike={() => handleLike(activeIdea)} onSave={() => handleSave(activeIdea)} onEdit={() => handleEditIdea(activeIdea)} onDelete={() => handleDeleteIdea(activeIdea)} onJoin={() => handleJoin(activeIdea.id)} onDirectReply={() => startReply()}/>
          {proposals.isPending ? <LoadingState>返信を読み込んでいます…</LoadingState>
            : proposals.error ? <EmptyState title="返信を表示できません" detail={errorMessage(proposals.error)}/>
            : <div className="reply-list">{proposalItems.map((proposal, index) => <ProposalThread key={proposal.id}
                proposal={proposal} replies={threadQueries[index].data ?? []} replyError={threadQueries[index].error}
                colors={replyColors} ownName={ownName} ownSkill={ownSkill}
                onReply={mentionName => startReply(proposal.id, mentionName)}
                invitations={invitationsForView}
                onOpenInvitation={isIdeaOwner ? targetId => updateInvitationView(targetId, { open: true }) : undefined}
                onChangeInvitationMessage={(targetId, message) => updateInvitationView(targetId, { draft: message })}
                onSendInvitation={targetId => sendProposalInvitationMutation.mutate({
                  ideaId: activeIdea.id,
                  targetId,
                  message: invitationViews[targetId]?.draft.trim() ?? "",
                }, { onSuccess: () => updateInvitationView(targetId, { open: false, draft: "" }) })}
                onCancelInvitation={targetId => {
                  if (invitationsForView[targetId]?.sentMessage !== undefined) {
                    cancelProposalInvitationMutation.mutate({ ideaId: activeIdea.id, targetId });
                  } else {
                    updateInvitationView(targetId, { open: false, draft: "" });
                  }
                }}
                onAdopt={isIdeaOwner ? () => adoptMutation.mutate(proposal.id) : undefined}/>)}</div>}
        </> : <EmptyState title="アイデアを表示できません" detail={errorMessage(detailQuery.error)}/>));
}
