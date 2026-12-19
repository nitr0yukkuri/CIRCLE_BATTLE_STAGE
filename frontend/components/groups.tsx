"use client";

import { sparkApi } from "@/lib/api";
import type { Team } from "@/lib/contracts";
import { useQuery } from "@tanstack/react-query";

import { relativeTime, teamAvatarColor } from "./core";

export function GroupRow({ team, onOpen, hasUnread = false }: { team: Team; onOpen: () => void; hasUnread?: boolean }) {
  const preview = useQuery({
    queryKey: ["teams", team.id, "messages", "preview"],
    queryFn: () => sparkApi.teamMessages(team.id, 1),
    staleTime: 30_000,
  });
  const latestMessage = preview.data?.items[0];
  return <button className="group-row" onClick={onOpen}>
    <span className="team-mark" style={{ backgroundColor: teamAvatarColor(team.id) }}>{team.idea_title.slice(0, 1)}</span>
    <span className="group-row-copy"><b>{team.idea_title}</b>
      {latestMessage && !latestMessage.deleted && <small>{latestMessage.sender_name}：{latestMessage.body}</small>}
      {preview.isLoadingError && <small>最新のトークを読み込めませんでした</small>}
    </span>
    {latestMessage && <time dateTime={latestMessage.created_at}>{relativeTime(latestMessage.created_at)}</time>}
    {hasUnread && <span className="group-row-unread-dot" role="img" aria-label="未読のチャットがあります"/>}
  </button>;
}
