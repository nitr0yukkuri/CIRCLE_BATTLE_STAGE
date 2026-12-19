"use client";

import { displaySkill,EmptyState,InviteCard,LoadErrorState,NotificationRow } from "@/components/shared";
import { useQueries } from "@tanstack/react-query";
import { applicationsApi } from "@/lib/api/applications";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function NotificationsScreen({ state }: { state: Pick<ConnectedPageState, "isAuthenticated" | "myIdeas" | "notifications" | "invitations" | "approveApplicationMutation" | "rejectApplicationMutation" | "invitationMutation" | "notificationReadMutation" | "openIdeaById" | "openTeam" | "notificationItems" | "invitationItems"> }) {
  const { isAuthenticated, myIdeas, notifications, invitations, approveApplicationMutation, rejectApplicationMutation, invitationMutation, notificationReadMutation, openIdeaById, openTeam, notificationItems, invitationItems } = state;
  const ownedIdeas = myIdeas.data?.items ?? [];
  const applicationQueries = useQueries({
    queries: ownedIdeas.map(idea => ({
      queryKey: ["ideas", idea.id, "applications"],
      queryFn: () => applicationsApi.ideaApplications(idea.id),
      enabled: isAuthenticated && myIdeas.isSuccess,
    })),
  });
  const incomingApplications = ownedIdeas.flatMap((idea, index) =>
    (applicationQueries[index]?.data ?? [])
      .filter(application => application.status === "pending")
      .map(application => ({ idea, application })),
  ).sort((a, b) => Date.parse(b.application.created_at) - Date.parse(a.application.created_at));
  const applicationQueriesSettled = myIdeas.isSuccess && applicationQueries.every(query => query.isSuccess);
  const retryApplications = () => {
    if (myIdeas.isError) void myIdeas.refetch();
    applicationQueries.forEach(query => { if (query.isError) void query.refetch(); });
  };

  return (<div className="notification-list">
        {!isAuthenticated && <EmptyState title="通知を見るにはログインしてください" detail="参加申請やチーム招待がここに届きます。"/>}
        {isAuthenticated && invitationItems.map(invitation => <InviteCard key={invitation.id}
          title={invitation.idea_title + "から招待"} message={invitation.message} pending={invitationMutation.isPending}
          onRespond={accept => invitationMutation.mutate({ id: invitation.id, accept })}/>)}
        {isAuthenticated && incomingApplications.map(({ idea, application }) => {
          const notification = notifications.data?.items.find(item => item.kind === "application" && item.reference_id === idea.id);
          const markRead = () => {
            if (notification && !notification.read_at) notificationReadMutation.mutate(notification.id);
          };
          const message = ["一緒に作りたい", application.user_skills?.[0] ? displaySkill(application.user_skills[0]) : ""].filter(Boolean).join("・");
          return <InviteCard key={application.id} title={idea.title} message={message}
            pending={approveApplicationMutation.isPending || rejectApplicationMutation.isPending}
            onRespond={accept => {
              markRead();
              if (accept) approveApplicationMutation.mutate(application.id);
              else rejectApplicationMutation.mutate(application.id);
            }}/>;
        })}
        {isAuthenticated && notificationItems.map(item => {
          const open = () => {
            if (!item.read_at) notificationReadMutation.mutate(item.id);
            if (item.reference_type === "idea" && item.reference_id) openIdeaById(item.reference_id);
            if (item.reference_type === "team" && item.reference_id) openTeam(item.reference_id);
          };
          return <NotificationRow key={item.id} item={item} onOpen={open}/>;
        })}
        {isAuthenticated && (myIdeas.isError || applicationQueries.some(query => query.isError)) &&
          <LoadErrorState title="参加希望を読み込めませんでした" onRetry={retryApplications}/>}
        {isAuthenticated && invitations.isError &&
          <LoadErrorState title="招待を読み込めませんでした" error={invitations.error} onRetry={() => void invitations.refetch()} retrying={invitations.isFetching}/>}
        {isAuthenticated && notifications.isError &&
          <LoadErrorState title="通知を読み込めませんでした" error={notifications.error} onRetry={() => void notifications.refetch()} retrying={notifications.isFetching}/>}
        {isAuthenticated && invitations.isSuccess && notifications.isSuccess && applicationQueriesSettled && !invitationItems.length && !incomingApplications.length && !notificationItems.length &&
          <EmptyState title="通知はありません" detail="新しい参加申請やチームの動きがここに表示されます。"/>}
      </div>);
}
