"use client";

import type { Proposal, ProposalReply } from "@/lib/contracts";
import { request } from "./client";

export const proposalsApi = {
  proposals: (ideaId: string) => request<Proposal[]>(`/api/ideas/${ideaId}/proposals`),
  createProposal: (ideaId: string, body: string) => request<Proposal>(`/api/ideas/${ideaId}/proposals`, "POST", { body }),
  proposalReplies: (proposalId: string) => request<ProposalReply[]>(`/api/proposals/${proposalId}/replies`),
  createProposalReply: (proposalId: string, body: string) => request<ProposalReply>(`/api/proposals/${proposalId}/replies`, "POST", { body }),
  adoptProposal: (proposalId: string) => request<Proposal>(`/api/proposals/${proposalId}/adopt`, "POST"),
};
