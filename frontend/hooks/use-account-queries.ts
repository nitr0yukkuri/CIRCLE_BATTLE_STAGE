"use client";

import { usersApi } from "@/lib/api/users";
import { skillOptions } from "@/screens/constants";
import { errorMessage } from "@/components/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export function useAccountQueries({ isAuthenticated, authReady, selectedProfileId, isProfile, notify }: {
  isAuthenticated: boolean; authReady: boolean; selectedProfileId: string; isProfile: boolean; notify: (message: string) => void;
}) {
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ["me"], queryFn: usersApi.me, enabled: isAuthenticated && authReady });
  const skills = useQuery({ queryKey: ["me", "skills"], queryFn: usersApi.mySkills, enabled: isAuthenticated && authReady });
  const ownSkill = isAuthenticated ? skills.data?.find(item => skillOptions.includes(item.name))?.name : undefined;
  const skillMutation = useMutation({
    mutationFn: (skill: string) => {
      const current = skills.data ?? [];
      return usersApi.setSkills([
        ...current.filter(item => !skillOptions.includes(item.name)),
        { name: skill, level: current.find(item => item.name === skill)?.level ?? 1 },
      ].map(({ name, level }) => ({ name, level })));
    },
    onSuccess: updated => queryClient.setQueryData(["me", "skills"], updated),
    onError: error => notify(errorMessage(error)),
  });
  const publicProfile = useQuery({ queryKey: ["users", selectedProfileId], queryFn: () => usersApi.publicProfile(selectedProfileId), enabled: Boolean(selectedProfileId) && isProfile });
  return { me, skills, ownSkill, skillMutation, publicProfile };
}
