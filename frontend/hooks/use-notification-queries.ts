"use client";

import { notificationsApi } from "@/lib/api/notifications";
import { isDatabaseQuotaError, pollingDelay } from "@/lib/query-polling";
import { useQuery } from "@tanstack/react-query";

export function useNotificationQueries(isAuthenticated: boolean, isNotifications: boolean) {
  // Keep unread state available to the bottom navigation and group list.
  const notifications = useQuery({
    queryKey: ["notifications"], queryFn: notificationsApi.notifications, enabled: isAuthenticated,
    refetchInterval: query => isAuthenticated ? pollingDelay(query.state.error, 90_000) : false,
    refetchOnWindowFocus: query => !isDatabaseQuotaError(query.state.error),
  });
  const invitations = useQuery({ queryKey: ["invitations"], queryFn: notificationsApi.invitations, enabled: isAuthenticated && isNotifications });
  return { notifications, invitations };
}
