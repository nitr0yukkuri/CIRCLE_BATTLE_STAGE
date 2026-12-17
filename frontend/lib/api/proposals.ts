"use client";

import type { Proposal, ProposalReply } from "@/lib/contracts";
import { request } from "./client";

export const proposalsApi = {
  proposals: (ideaId: string) => request<Proposal[]>(`/api/ideas/${ideaId}/proposals`),
  createProposal: (ideaId: string, body: string) => request<Proposal>(`/api/ideas/${ideaId}/proposals`, "POST", { body }),
  deleteProposal: (proposalId: string) => request<void>(`/api/proposals/${proposalId}`, "DELETE"),
  proposalReplies: (proposalId: string) => request<ProposalReply[]>(`/api/proposals/${proposalId}/replies`),
  createProposalReply: (proposalId: string, body: string) => request<ProposalReply>(`/api/proposals/${proposalId}/replies`, "POST", { body }),
  adoptProposal: (proposalId: string) => request<Proposal>(`/api/proposals/${proposalId}/adopt`, "POST"),
  proposalInvitations: (ideaId: string) => request<{ target_id: string; message: string }[]>(`/api/ideas/${ideaId}/proposal-invitations`),
  inviteProposalTarget: (ideaId: string, targetId: string, message: string) =>
    request<void>(`/api/ideas/${ideaId}/proposal-targets/${targetId}/invitation`, "POST", { message }),
  cancelProposalInvitation: (ideaId: string, targetId: string) =>
    request<void>(`/api/ideas/${ideaId}/proposal-targets/${targetId}/invitation`, "DELETE"),
};
