"use client";

import { ApplicationNotification,EmptyState,errorMessage,InviteCard,NotificationRow } from "@/components/shared";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function NotificationsScreen({ state }: { state: Pick<ConnectedPageState, "isAuthenticated" | "notifications" | "invitations" | "approveApplicationMutation" | "rejectApplicationMutation" | "invitationMutation" | "notificationReadMutation" | "openIdeaById" | "openTeam" | "notificationItems" | "seenApplications" | "invitationItems"> }) {
  const { isAuthenticated, notifications, invitations, approveApplicationMutation, rejectApplicationMutation, invitationMutation, notificationReadMutation, openIdeaById, openTeam, notificationItems, seenApplications, invitationItems } = state;
  return (<div className="notification-list">
        {!isAuthenticated && <EmptyState title="通知を見るにはログインしてください" detail="参加申請やチーム招待がここに届きます。"/>}
        {isAuthenticated && invitationItems.map(invitation => <InviteCard key={invitation.id}
          title={invitation.idea_title + "から招待"} message={invitation.message} pending={invitationMutation.isPending}
          onRespond={accept => invitationMutation.mutate({ id: invitation.id, accept })}/>)}
        {isAuthenticated && notificationItems.map(item => {
          const open = () => {
            if (!item.read_at) notificationReadMutation.mutate(item.id);
            if (item.reference_type === "idea" && item.reference_id) openIdeaById(item.reference_id);
            if (item.reference_type === "team" && item.reference_id) openTeam(item.reference_id);
          };
          if (item.kind === "application" && item.reference_type === "idea" && item.reference_id) {
            if (seenApplications.has(item.reference_id)) return null;
            seenApplications.add(item.reference_id);
            return <ApplicationNotification key={item.id} item={item} ideaId={item.reference_id} onOpen={open}
              pending={approveApplicationMutation.isPending || rejectApplicationMutation.isPending}
              onRespond={(id, accept) => {
                if (!item.read_at) notificationReadMutation.mutate(item.id);
                if (accept) approveApplicationMutation.mutate(id);
                else rejectApplicationMutation.mutate(id);
              }}/>;
          }
          return <NotificationRow key={item.id} item={item} onOpen={open}/>;
        })}
        {isAuthenticated && notifications.isLoadingError &&
          <EmptyState title="通知を読み込めませんでした" detail={errorMessage(notifications.error)}/>}
        {isAuthenticated && invitations.isSuccess && notifications.isSuccess && !invitationItems.length && !notificationItems.length &&
          <EmptyState title="通知はありません" detail="新しい参加申請やチームの動きがここに表示されます。"/>}
      </div>);
}
