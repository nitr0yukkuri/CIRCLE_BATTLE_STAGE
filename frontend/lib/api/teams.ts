"use client";

import type { Page, Team, TeamDecision, TeamDetail, TeamFinalSummary, TeamMessage } from "@/lib/contracts";
import { apiRequest, request } from "./client";

export const teamsApi = {
  teams: () => request<Team[]>("/api/me/teams"),
  team: (teamId: string) => request<TeamDetail>(`/api/teams/${teamId}`),
  finalSummary: (teamId: string) => request<TeamFinalSummary | null>(`/api/teams/${teamId}/final-summary`),
  createFinalSummary: (teamId: string) => request<TeamFinalSummary>(`/api/teams/${teamId}/final-summary`, "POST"),
  leaveTeam: (teamId: string) => request<void>(`/api/teams/${teamId}/leave`, "POST"),
  deleteTeam: (teamId: string) => request<void>(`/api/teams/${teamId}`, "DELETE"),
  teamDecisions: (teamId: string) => request<TeamDecision[]>(`/api/teams/${teamId}/decisions`),
  createTeamDecision: (teamId: string, title: string, body: string) =>
    request<TeamDecision>(`/api/teams/${teamId}/decisions`, "POST", { title, body }),
  updateTeamDecision: (decisionId: string, status: TeamDecision["status"]) =>
    request<TeamDecision>(`/api/decisions/${decisionId}`, "PATCH", { status }),
  removeTeamDecision: (decisionId: string) => request<void>(`/api/decisions/${decisionId}`, "DELETE"),
  teamMessages: (teamId: string, limit = 100, cursor?: string, signal?: AbortSignal) => {
    const params = new URLSearchParams({ limit: String(limit) });
    if (cursor) params.set("cursor", cursor);
    return apiRequest<Page<TeamMessage>>(`/api/teams/${teamId}/messages?${params}`, { signal });
  },
  sendTeamMessage: (teamId: string, body: string, clientMessageId: string) =>
    request<TeamMessage>(`/api/teams/${teamId}/messages`, "POST", { body, client_message_id: clientMessageId }),
  editTeamMessage: (messageId: string, body: string) =>
    request<TeamMessage>(`/api/messages/${encodeURIComponent(messageId)}`, "PATCH", { body }),
  deleteTeamMessage: (messageId: string) =>
    request<void>(`/api/messages/${encodeURIComponent(messageId)}`, "DELETE"),
};
