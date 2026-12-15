"use client";

import { sparkApi } from "@/lib/api";
import type { Team } from "@/lib/contracts";
import { useQuery } from "@tanstack/react-query";

import { relativeTime } from "./core";

export function GroupRow({ team, onOpen }: { team: Team; onOpen: () => void }) {
  const latestMessage = useQuery({
    queryKey: ["teams", team.id, "messages", "preview"],
    queryFn: () => sparkApi.teamMessages(team.id, 1),
    staleTime: 30_000,
  }).data?.items[0];
  return <button className="group-row" onClick={onOpen}>
    <span className="team-mark">{team.idea_title.slice(0, 1)}</span>
    <span className="group-row-copy"><b>{team.idea_title}</b>
      <small>{latestMessage && !latestMessage.deleted ? `${latestMessage.sender_name}：${latestMessage.body}` : `チームメンバー ${team.member_count}/${team.max_members}人`}</small>
    </span>
    {latestMessage && <time dateTime={latestMessage.created_at}>{relativeTime(latestMessage.created_at)}</time>}
  </button>;
}
