"use client";

import type { Application, Team } from "@/lib/contracts";
import { request } from "./client";

export const applicationsApi = {
  apply: (ideaId: string, message: string) => request<Application>(`/api/ideas/${ideaId}/applications`, "POST", { message }),
  myApplications: () => request<Application[]>("/api/me/applications"),
  ideaApplications: (ideaId: string) => request<Application[]>(`/api/ideas/${ideaId}/applications`),
  approveApplication: (applicationId: string) => request<Team>(`/api/applications/${applicationId}/approve`, "POST"),
  rejectApplication: (applicationId: string) => request<void>(`/api/applications/${applicationId}/reject`, "POST"),
  withdrawApplication: (applicationId: string) => request<void>(`/api/applications/${applicationId}`, "DELETE"),
};
