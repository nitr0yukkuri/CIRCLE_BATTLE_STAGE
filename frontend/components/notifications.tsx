"use client";

import { sparkApi } from "@/lib/api";
import type { Notification } from "@/lib/contracts";
import { ideaDetailQuery } from "@/lib/queries/ideas";
import { useQuery } from "@tanstack/react-query";

import { Icon,relativeTime } from "./core";

export function NotificationRow({ item, title, onOpen }: { item: Notification; title?: string; onOpen: () => void }) {
  return <button className="notification-card" onClick={onOpen}>
    <span className="notification-type-icon"><Icon name={item.kind === "application" ? "addUser" : "chat"} size={22}/></span>
    <span className="notification-copy"><b>{title ?? item.title}</b>
      <span className={item.kind === "reply" ? "notification-reply-body" : undefined}>
        {item.kind === "application" ? "一緒に作りたい" : item.kind === "reply" ? `「${item.body}」` : item.body}
      </span>
      <small>{relativeTime(item.created_at)}</small>
    </span>
    {!item.read_at && <span className="unread-dot"/>}
  </button>;
}

export function ApplicationNotification({ item, ideaId, onOpen, pending, onRespond }: {
  item: Notification; ideaId: string; onOpen: () => void; pending: boolean; onRespond: (id: string, accept: boolean) => void;
}) {
  const idea = useQuery(ideaDetailQuery(ideaId));
  const applications = useQuery({ queryKey: ["ideas", ideaId, "applications"], queryFn: () => sparkApi.ideaApplications(ideaId) });
  const requests = applications.data?.filter(application => application.status === "pending") ?? [];
  if (idea.data && requests.length) {
    return requests.map(application => <InviteCard key={application.id} title={idea.data.title}
      message={["一緒に作りたい", application.user_skills?.[0]].filter(Boolean).join(" ・ ")}
      pending={pending} onOpen={onOpen} onRespond={accept => onRespond(application.id, accept)}/>);
  }
  return <NotificationRow item={item} title={idea.data?.title} onOpen={onOpen}/>;
}

export function InviteCard({ title, message, pending, onOpen, onRespond }: {
  title: string; message: string; pending: boolean; onOpen?: () => void; onRespond: (accept: boolean) => void;
}) {
  const Main = onOpen ? "button" : "div";
  return <div className="invite-card">
    <Main className="invite-main" onClick={onOpen}><span className="notification-type-icon"><Icon name="addUser" size={22}/></span>
      <span><b>{title}</b>{message && <small>{message}</small>}</span>
    </Main>
    <div className="invite-actions">
      <button className="accept-button" disabled={pending} onClick={() => onRespond(true)}>承認</button>
      <button className="decline-button" disabled={pending} onClick={() => onRespond(false)}>拒否</button>
    </div>
  </div>;
}
