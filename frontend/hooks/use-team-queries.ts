"use client";

import { teamsApi } from "@/lib/api/teams";
import { isDatabaseQuotaError, pollingDelay } from "@/lib/query-polling";
import { useQuery } from "@tanstack/react-query";

export function useTeamQueries({ isAuthenticated, authReady, selectedTeamId, isTalk }: {
  isAuthenticated: boolean; authReady: boolean; selectedTeamId: string; isTalk: boolean;
}) {
  const teams = useQuery({ queryKey: ["teams", "mine"], queryFn: teamsApi.teams, enabled: isAuthenticated && authReady });
  const teamDetail = useQuery({ queryKey: ["teams", selectedTeamId], queryFn: () => teamsApi.team(selectedTeamId), enabled: isAuthenticated && Boolean(selectedTeamId) });
  const teamMessages = useQuery({
    queryKey: ["teams", selectedTeamId, "messages"], queryFn: () => teamsApi.teamMessages(selectedTeamId),
    enabled: isAuthenticated && isTalk && Boolean(selectedTeamId),
    refetchInterval: query => isTalk ? pollingDelay(query.state.error, 60_000) : false,
    refetchOnWindowFocus: query => !isDatabaseQuotaError(query.state.error),
  });
  return { teams, teamDetail, teamMessages };
}
