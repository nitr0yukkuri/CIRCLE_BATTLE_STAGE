"use client";

import type { Team } from "@/lib/contracts";

import { relativeTime, teamAvatarColor } from "./core";

export function GroupRow({ team, onOpen, hasUnread = false }: { team: Team; onOpen: () => void; hasUnread?: boolean }) {
  const latestMessage = team.latest_message;
  return <button className="group-row" onClick={onOpen}>
    <span className="team-mark" style={{ backgroundColor: teamAvatarColor(team.id) }}>{team.idea_title.slice(0, 1)}</span>
    <span className="group-row-copy"><b>{team.idea_title}</b>
      {latestMessage && !latestMessage.deleted && <small>{latestMessage.sender_name}：{latestMessage.body}</small>}
    </span>
    {latestMessage && <time dateTime={latestMessage.created_at}>{relativeTime(latestMessage.created_at)}</time>}
    {hasUnread && <span className="group-row-unread-dot" role="img" aria-label="未読のチャットがあります"/>}
  </button>;
}
