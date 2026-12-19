"use client";

import { teamsApi } from "@/lib/api/teams";
import { useQuery } from "@tanstack/react-query";

export function useTeamQueries({ isAuthenticated, authReady, selectedTeamId, isTalk }: {
  isAuthenticated: boolean; authReady: boolean; selectedTeamId: string; isTalk: boolean;
}) {
  const teams = useQuery({ queryKey: ["teams", "mine"], queryFn: teamsApi.teams, enabled: isAuthenticated && authReady });
  const teamDetail = useQuery({ queryKey: ["teams", selectedTeamId], queryFn: () => teamsApi.team(selectedTeamId), enabled: isAuthenticated && Boolean(selectedTeamId) });
  const teamMessages = useQuery({ queryKey: ["teams", selectedTeamId, "messages"], queryFn: () => teamsApi.teamMessages(selectedTeamId), enabled: isAuthenticated && isTalk && Boolean(selectedTeamId), refetchInterval: 10_000 });
  return { teams, teamDetail, teamMessages };
}
