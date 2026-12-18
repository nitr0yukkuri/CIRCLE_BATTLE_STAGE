"use client";

import type { Page, Team, TeamAIConsent, TeamDecision, TeamDetail, TeamFinalSummary, TeamMessage } from "@/lib/contracts";
import { request } from "./client";

export const teamsApi = {
  teams: () => request<Team[]>("/api/me/teams"),
  team: (teamId: string) => request<TeamDetail>(`/api/teams/${teamId}`),
  teamAIConsent: (teamId: string) => request<TeamAIConsent>(`/api/teams/${teamId}/ai-consent`),
  setTeamAIConsent: (teamId: string, consent: boolean) =>
    request<void>(`/api/teams/${teamId}/ai-consent`, "PUT", { consent }),
  finalSummary: (teamId: string) => request<TeamFinalSummary | null>(`/api/teams/${teamId}/final-summary`),
  createFinalSummary: (teamId: string) => request<TeamFinalSummary>(`/api/teams/${teamId}/final-summary`, "POST"),
  leaveTeam: (teamId: string, newLeaderPublicId?: string) =>
    request<void>(`/api/teams/${teamId}/leave`, "POST", { new_leader_public_id: newLeaderPublicId ?? null }),
  teamDecisions: (teamId: string) => request<TeamDecision[]>(`/api/teams/${teamId}/decisions`),
  createTeamDecision: (teamId: string, title: string, body: string) =>
    request<TeamDecision>(`/api/teams/${teamId}/decisions`, "POST", { title, body }),
  updateTeamDecision: (decisionId: string, status: TeamDecision["status"]) =>
    request<TeamDecision>(`/api/decisions/${decisionId}`, "PATCH", { status }),
  removeTeamDecision: (decisionId: string) => request<void>(`/api/decisions/${decisionId}`, "DELETE"),
  teamMessages: (teamId: string, limit = 100) => request<Page<TeamMessage>>(`/api/teams/${teamId}/messages?limit=${limit}`),
  sendTeamMessage: (teamId: string, body: string, clientMessageId: string) =>
    request<TeamMessage>(`/api/teams/${teamId}/messages`, "POST", { body, client_message_id: clientMessageId }),
};
