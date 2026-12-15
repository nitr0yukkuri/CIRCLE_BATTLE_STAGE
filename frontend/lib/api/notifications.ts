"use client";

import type { Invitation, Notification, Page, Team } from "@/lib/contracts";
import { request } from "./client";

export const notificationsApi = {
  notifications: () => request<Page<Notification>>("/api/me/notifications?limit=100"),
  markNotificationRead: (id: string) => request<void>(`/api/notifications/${id}/read`, "PATCH"),
  markAllNotificationsRead: () => request<void>("/api/notifications/read-all", "POST"),
  invitations: () => request<Invitation[]>("/api/me/invitations"),
  respondToInvitation: (id: string, accept: boolean) => request<Team>(`/api/invitations/${id}/${accept ? "accept" : "decline"}`, "POST"),
};
