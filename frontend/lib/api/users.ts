"use client";

import type { Me, PublicProfile } from "@/lib/contracts";
import { request } from "./client";

export const usersApi = {
  me: () => request<Me>("/api/me"),
  updateMe: (update: Partial<Pick<Me, "full_name" | "share_full_name_with_team">>) =>
    request<Me>("/api/me", "PATCH", update),
  mySkills: () => request<{ name: string; level: number }[]>("/api/me/skills"),
  setSkills: (skills: { name: string; level: number }[]) =>
    request<{ name: string; level: number }[]>("/api/me/skills", "PUT", skills),
  publicProfile: (publicId: string) => request<PublicProfile>(`/api/users/${publicId}`),
};
