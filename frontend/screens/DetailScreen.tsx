"use client";

import { EmptyState,errorMessage,IdeaDetailView,ProposalThread,LoadingState } from "@/components/shared";
import type { ProposalInvitationViewState } from "@/components/detail";
import type { ConnectedPageState } from "@/screens/useConnectedPage";
import { useState } from "react";

export function DetailScreen({ state }: { state: Pick<ConnectedPageState, "isAuthenticated" | "navigate" | "detailQuery" | "proposals" | "proposalItems" | "threadQueries" | "me" | "ownSkill" | "applications" | "applyMutation" | "withdrawApplicationMutation" | "startReply" | "handleLike" | "handleSave" | "handleEditIdea" | "handleDeleteIdea" | "handleJoin" | "activeIdea" | "replyColors" | "ownName" | "activeApplication"> }) {
  const { isAuthenticated, navigate, detailQuery, proposals, proposalItems, threadQueries, me, ownSkill, applications, applyMutation, withdrawApplicationMutation, startReply, handleLike, handleSave, handleEditIdea, handleDeleteIdea, handleJoin, activeIdea, replyColors, ownName, activeApplication } = state;
  const [invitationViews, setInvitationViews] = useState<Record<string, ProposalInvitationViewState>>({});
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
                invitations={invitationViews}
                onOpenInvitation={me.data?.public_id === activeIdea.author_public_id ? targetId => updateInvitationView(targetId, { open: true }) : undefined}
                onChangeInvitationMessage={(targetId, message) => updateInvitationView(targetId, { draft: message })}
                onSendInvitation={targetId => updateInvitationView(targetId, { open: false, sentMessage: invitationViews[targetId]?.draft.trim() ?? "" })}
                onCancelInvitation={targetId => updateInvitationView(targetId, { open: false, draft: "", sentMessage: undefined })}/>)}</div>}
        </> : <EmptyState title="アイデアを表示できません" detail={errorMessage(detailQuery.error)}/>));
}
