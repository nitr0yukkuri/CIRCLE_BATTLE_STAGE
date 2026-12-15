"use client";

import { applicationsApi } from "@/lib/api/applications";
import { useQuery } from "@tanstack/react-query";

export function useApplicationQueries({ isAuthenticated, authReady, selectedIdeaId, canViewApplications }: {
  isAuthenticated: boolean; authReady: boolean; selectedIdeaId: string; canViewApplications: boolean;
}) {
  const applications = useQuery({ queryKey: ["applications", "mine"], queryFn: applicationsApi.myApplications, enabled: isAuthenticated && authReady });
  const ideaApplications = useQuery({ queryKey: ["ideas", selectedIdeaId, "applications"], queryFn: () => applicationsApi.ideaApplications(selectedIdeaId), enabled: isAuthenticated && canViewApplications });
  return { applications, ideaApplications };
}
