"use client";

import { displaySkill,EmptyState,errorMessage,InviteCard,NotificationRow } from "@/components/shared";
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
  const applicationQueryError = myIdeas.error ?? applicationQueries.find(query => query.isError)?.error;
  const applicationQueriesSettled = myIdeas.isSuccess && applicationQueries.every(query => query.isSuccess || query.isError);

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
        {isAuthenticated && myIdeas.isLoadingError &&
          <EmptyState title="参加希望を読み込めませんでした" detail={errorMessage(myIdeas.error)}/>}
        {isAuthenticated && !myIdeas.isLoadingError && applicationQueries.some(query => query.isLoadingError) &&
          <EmptyState title="参加希望を読み込めませんでした" detail={errorMessage(applicationQueryError)}/>}
        {isAuthenticated && notifications.isLoadingError &&
          <EmptyState title="通知を読み込めませんでした" detail={errorMessage(notifications.error)}/>}
        {isAuthenticated && invitations.isSuccess && notifications.isSuccess && applicationQueriesSettled && !invitationItems.length && !incomingApplications.length && !notificationItems.length &&
          <EmptyState title="通知はありません" detail="新しい参加申請やチームの動きがここに表示されます。"/>}
      </div>);
}
