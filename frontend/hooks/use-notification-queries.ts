"use client";

import { notificationsApi } from "@/lib/api/notifications";
import { useQuery } from "@tanstack/react-query";

export function useNotificationQueries(isAuthenticated: boolean, isNotifications: boolean) {
  const notifications = useQuery({ queryKey: ["notifications"], queryFn: notificationsApi.notifications, enabled: isAuthenticated && isNotifications, refetchInterval: 10_000 });
  const invitations = useQuery({ queryKey: ["invitations"], queryFn: notificationsApi.invitations, enabled: isAuthenticated && isNotifications });
  return { notifications, invitations };
}
