"use client";

import type { Notification } from "@/lib/contracts";

import { Icon,relativeTime } from "./core";

export function NotificationRow({ item, title, onOpen }: { item: Notification; title?: string; onOpen: () => void }) {
  const message = item.kind === "application" ? "" : item.kind === "reply" ? `「${item.body}」` : item.body;
  return <button className="notification-card" onClick={onOpen}>
    <span className="notification-type-icon"><Icon name={item.kind === "application" ? "addUser" : "chat"} size={22}/></span>
    <span className="notification-copy"><b>{title ?? item.title}</b>
      {message && <span className={item.kind === "reply" ? "notification-reply-body" : undefined}>{message}</span>}
      <small>{relativeTime(item.created_at)}</small>
    </span>
    {!item.read_at && <span className="unread-dot"/>}
  </button>;
}

export function InviteCard({ title, message, pending, onRespond }: {
  title: string; message: string; pending: boolean; onRespond: (accept: boolean) => void;
}) {
  return <div className="invite-card">
    <div className="invite-main"><span className="notification-type-icon"><Icon name="addUser" size={22}/></span>
      <span><b>{title}</b>{message && <small>{message}</small>}</span>
    </div>
    <div className="invite-actions">
      <button className="accept-button" disabled={pending} onClick={() => onRespond(true)}>承認</button>
      <button className="decline-button" disabled={pending} onClick={() => onRespond(false)}>拒否</button>
    </div>
  </div>;
}
