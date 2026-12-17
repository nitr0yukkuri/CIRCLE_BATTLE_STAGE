"use client";

import { applicationsApi } from "@/lib/api/applications";
import { useQuery } from "@tanstack/react-query";

export function useApplicationQueries({ isAuthenticated, authReady }: {
  isAuthenticated: boolean; authReady: boolean;
}) {
  const applications = useQuery({ queryKey: ["applications", "mine"], queryFn: applicationsApi.myApplications, enabled: isAuthenticated && authReady });
  return { applications };
}
