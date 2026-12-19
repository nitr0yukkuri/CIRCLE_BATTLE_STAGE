"use client";

import { useQueries, useQuery } from "@tanstack/react-query";
import { ideasApi } from "@/lib/api/ideas";
import { proposalsApi } from "@/lib/api/proposals";
import { proposalRepliesQuery, proposalsQuery } from "@/lib/queries/ideas";

export function useSentProposalInvitations(enabled: boolean) {
  const myIdeasQuery = useQuery({
    queryKey: ["ideas", "mine", "all-for-outgoing-invitations"],
    queryFn: ideasApi.allMyIdeas,
    enabled,
  });
  const ideas = (myIdeasQuery.data ?? []).filter(idea => idea.status !== "draft");

  const invitationQueries = useQueries({
    queries: ideas.map(idea => ({
      queryKey: ["ideas", idea.id, "proposal-invitations"],
      queryFn: () => proposalsApi.proposalInvitations(idea.id),
      enabled,
    })),
  });

  const invitationGroups = ideas.flatMap((idea, index) => {
    const invitations = invitationQueries[index]?.data ?? [];
    return invitations.length ? [{ idea, invitations }] : [];
  });

  const proposalQueries = useQueries({
    queries: invitationGroups.map(({ idea }) => proposalsQuery(idea.id)),
  });

  const replyQueryTargets = invitationGroups.flatMap((group, index) => {
    const proposals = proposalQueries[index]?.data;
    if (!proposals) return [];
    const rootProposalIds = new Set(proposals.map(proposal => proposal.id));
    const hasReplyTarget = group.invitations.some(invitation => !rootProposalIds.has(invitation.target_id));
    return hasReplyTarget ? proposals.map(proposal => ({ idea: group.idea, proposal })) : [];
  });

  const replyQueries = useQueries({
    queries: replyQueryTargets.map(({ proposal }) => proposalRepliesQuery(proposal.id)),
  });

  const replyByTarget = new Map<string, { author_name: string; author_skills?: string[] }>();
  replyQueryTargets.forEach(({ idea, proposal }, index) => {
    for (const reply of replyQueries[index]?.data ?? []) {
      replyByTarget.set(`${idea.id}:${reply.id}`, reply);
    }
  });

  const seenInvitees = new Set<string>();
  const invitations = invitationGroups.flatMap((group, index) => group.invitations.flatMap(invitation => {
    const rootProposal = proposalQueries[index]?.data?.find(proposal => proposal.id === invitation.target_id);
    const target = rootProposal ?? replyByTarget.get(`${group.idea.id}:${invitation.target_id}`);
    if (!target) return [];

    const recipientKey = `${group.idea.id}:${target.author_name}`;
    if (seenInvitees.has(recipientKey)) return [];
    seenInvitees.add(recipientKey);

    return [{
      idea_id: group.idea.id,
      idea_title: group.idea.title,
      target_id: invitation.target_id,
      target_name: target.author_name,
      target_skill: target.author_skills?.[0],
    }];
  }));

  const queries = [
    myIdeasQuery,
    ...invitationQueries,
    ...proposalQueries,
    ...replyQueries,
  ];
  const isPending = enabled && queries.some(query => query.isPending);
  const error = queries.find(query => query.isError)?.error ?? null;
  const retry = () => { queries.forEach(query => { if (query.isError) void query.refetch(); }); };

  return { invitations, isPending, error, retry };
}
