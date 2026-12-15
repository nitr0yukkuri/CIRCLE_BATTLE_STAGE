"use client";

import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import type {
  Application, Idea, Invitation, Me, Notification, Page, Proposal, ProposalReply,
  PublicProfile, Reaction, Team, TeamDecision, TeamDetail, TeamMessage,
} from "@/lib/contracts";

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const apiBase = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000").replace(/\/$/, "");

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body && !(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const supabase = getSupabaseBrowserClient();
  if (supabase && !headers.has("Authorization")) {
    const { data } = await supabase.auth.getSession();
    if (data.session?.access_token) headers.set("Authorization", `Bearer ${data.session.access_token}`);
  }

  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, { ...init, headers, cache: "no-store" });
  } catch {
    throw new ApiError("APIに接続できません。バックエンドの起動状態を確認してください。", 0);
  }

  if (response.status === 204) return undefined as T;
  const contentType = response.headers.get("content-type") ?? "";
  const result: unknown = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : await response.text().catch(() => "");

  if (!response.ok) {
    const body = typeof result === "object" && result !== null ? (result as { error?: { code?: string; message?: string; request_id?: string }; detail?: unknown }) : undefined;
    const apiMessage = body?.error?.message ?? (typeof body?.detail === "string" ? body.detail : undefined);
    const message = apiMessage
      ? apiMessage
      : response.status === 401
        ? "この操作にはログインが必要です。"
        : `API request failed (${response.status})`;
    throw new ApiError(message, response.status, body?.error?.code, body?.error?.request_id);
  }
  return result as T;
}

export function jsonBody(value: unknown): string {
  return JSON.stringify(value);
}

type ImageUploadTicket = { storage_path: string; token: string; max_bytes: number };
type SignedImageUrl = { signed_url: string; expires_in: number };

function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  return apiRequest<T>(path, { method, ...(body === undefined ? {} : { body: jsonBody(body) }) });
}

export const sparkApi = {
  feed: (sort: "recommended" | "new" = "recommended") => request<Page<Idea>>(`/api/ideas/feed?sort=${sort}`),
  tagFeed: (cursor: string | null) => request<Page<Idea>>(`/api/ideas/feed?sort=recommended&limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`),
  searchIdeas: (query: string, cursor?: string | null) =>
    request<Page<Idea>>(`/api/ideas/search?q=${encodeURIComponent(query)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`),
  idea: (id: string) => request<Idea>(`/api/ideas/${encodeURIComponent(id)}`),
  myIdeas: () => request<Page<Idea>>("/api/ideas/mine/list"),
  bookmarks: () => request<Page<Idea>>("/api/me/bookmarks"),
  createIdea: (input: { title: string; description: string; tags: string[]; status: "draft" | "recruiting"; max_members: number }) =>
    request<Idea>("/api/ideas", "POST", input),
  updateIdeaDraft: (id: string, input: { title: string; description: string; tags: string[] }) =>
    request<Idea>(`/api/ideas/${id}`, "PATCH", input),
  publishIdea: (ideaId: string) => request<Idea>(`/api/ideas/${ideaId}`, "PATCH", { status: "recruiting" }),
  createImageUploadTicket: (ideaId: string, contentType: string) =>
    request<ImageUploadTicket>(`/api/ideas/${ideaId}/images/upload-url`, "POST", { content_type: contentType }),
  uploadIdeaImage: async (ideaId: string, file: File) => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) throw new ApiError("画像アップロードの準備ができていません。", 0);
    const ticket = await sparkApi.createImageUploadTicket(ideaId, file.type);
    if (file.size > ticket.max_bytes) throw new ApiError("画像は10MB以下にしてください。", 413);
    const { error } = await supabase.storage.from("idea-images").uploadToSignedUrl(ticket.storage_path, ticket.token, file, { contentType: file.type, upsert: false });
    if (error) throw new ApiError("画像をアップロードできませんでした。アイデアの下書きは保存されています。", 0);
  },
  ideaImageUrl: (ideaId: string, position: number) => request<SignedImageUrl>(`/api/ideas/${ideaId}/images/${position}/signed-url`),
  likeIdea: (id: string, active: boolean) => request<Reaction>(`/api/ideas/${id}/likes`, active ? "PUT" : "DELETE"),
  bookmarkIdea: (id: string, active: boolean) => request<Reaction>(`/api/ideas/${id}/bookmarks`, active ? "PUT" : "DELETE"),
  proposals: (ideaId: string) => request<Proposal[]>(`/api/ideas/${ideaId}/proposals`),
  createProposal: (ideaId: string, body: string) => request<Proposal>(`/api/ideas/${ideaId}/proposals`, "POST", { body }),
  proposalReplies: (proposalId: string) => request<ProposalReply[]>(`/api/proposals/${proposalId}/replies`),
  createProposalReply: (proposalId: string, body: string) => request<ProposalReply>(`/api/proposals/${proposalId}/replies`, "POST", { body }),
  adoptProposal: (proposalId: string) => request<Proposal>(`/api/proposals/${proposalId}/adopt`, "POST"),
  apply: (ideaId: string, message: string) => request<Application>(`/api/ideas/${ideaId}/applications`, "POST", { message }),
  myApplications: () => request<Application[]>("/api/me/applications"),
  ideaApplications: (ideaId: string) => request<Application[]>(`/api/ideas/${ideaId}/applications`),
  approveApplication: (applicationId: string) => request<Team>(`/api/applications/${applicationId}/approve`, "POST"),
  rejectApplication: (applicationId: string) => request<void>(`/api/applications/${applicationId}/reject`, "POST"),
  withdrawApplication: (applicationId: string) => request<void>(`/api/applications/${applicationId}`, "DELETE"),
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
  notifications: () => request<Page<Notification>>("/api/me/notifications?limit=100"),
  markNotificationRead: (id: string) => request<void>(`/api/notifications/${id}/read`, "PATCH"),
  markAllNotificationsRead: () => request<void>("/api/notifications/read-all", "POST"),
  invitations: () => request<Invitation[]>("/api/me/invitations"),
  respondToInvitation: (id: string, accept: boolean) => request<Team>(`/api/invitations/${id}/${accept ? "accept" : "decline"}`, "POST"),
  me: () => request<Me>("/api/me"),
  mySkills: () => request<{ name: string; level: number }[]>("/api/me/skills"),
  setSkills: (skills: { name: string; level: number }[]) =>
    request<{ name: string; level: number }[]>("/api/me/skills", "PUT", skills),
  setTeamSummaryConsent: (teamId: string, consent: boolean) =>
    request<void>(`/api/teams/${teamId}/ai-consent`, "PUT", { consent }),
  summarizeTeam: (teamId: string, title: string) =>
    request<{ result: { text: string; suggestions: string[] }; fallback: boolean }>("/api/ai/assist", "POST", {
      task: "discussion_summary", title, team_id: teamId, team_data_consent: true,
    }),
  publicProfile: (publicId: string) => request<PublicProfile>(`/api/users/${publicId}`),
};
