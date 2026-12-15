"use client";

import type { Page, Team, TeamDecision, TeamDetail, TeamMessage } from "@/lib/contracts";
import { request } from "./client";

export const teamsApi = {
  teams: () => request<Team[]>("/api/me/teams"),
  team: (teamId: string) => request<TeamDetail>(`/api/teams/${teamId}`),
  teamDecisions: (teamId: string) => request<TeamDecision[]>(`/api/teams/${teamId}/decisions`),
  createTeamDecision: (teamId: string, title: string, body: string) =>
    request<TeamDecision>(`/api/teams/${teamId}/decisions`, "POST", { title, body }),
  updateTeamDecision: (decisionId: string, status: TeamDecision["status"]) =>
    request<TeamDecision>(`/api/decisions/${decisionId}`, "PATCH", { status }),
  teamMessages: (teamId: string, limit = 100) => request<Page<TeamMessage>>(`/api/teams/${teamId}/messages?limit=${limit}`),
  sendTeamMessage: (teamId: string, body: string, clientMessageId: string) =>
    request<TeamMessage>(`/api/teams/${teamId}/messages`, "POST", { body, client_message_id: clientMessageId }),
  setTeamSummaryConsent: (teamId: string, consent: boolean) =>
    request<void>(`/api/teams/${teamId}/ai-consent`, "PUT", { consent }),
  summarizeTeam: (teamId: string, title: string) =>
    request<{ result: { text: string; suggestions: string[] }; fallback: boolean }>("/api/ai/assist", "POST", {
      task: "discussion_summary", title, team_id: teamId, team_data_consent: true,
    }),
};
