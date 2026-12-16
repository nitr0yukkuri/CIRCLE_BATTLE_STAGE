"use client";

import { notificationsApi } from "@/lib/api/notifications";
import { useQuery } from "@tanstack/react-query";

export function useNotificationQueries(isAuthenticated: boolean, isNotifications: boolean) {
  // Keep unread state available to the bottom navigation and group list.
  const notifications = useQuery({ queryKey: ["notifications"], queryFn: notificationsApi.notifications, enabled: isAuthenticated, refetchInterval: isAuthenticated ? 10_000 : false });
  const invitations = useQuery({ queryKey: ["invitations"], queryFn: notificationsApi.invitations, enabled: isAuthenticated && isNotifications });
  return { notifications, invitations };
}
