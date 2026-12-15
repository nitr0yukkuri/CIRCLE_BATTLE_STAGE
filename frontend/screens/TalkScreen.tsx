"use client";

import { EmptyState,Icon,IncomingMessage,OutgoingMessage,relativeTime,LoadingState } from "@/components/shared";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function TalkScreen({ state }: { state: Pick<ConnectedPageState, "me" | "teamDetail" | "teamMessages" | "messages"> }) {
  const { me, teamDetail, teamMessages, messages } = state;
  return (<>{teamDetail.isPending || teamMessages.isPending ? <LoadingState>トークを読み込んでいます…</LoadingState> : <><aside className="conversation-context"><Icon name="megaphone" size={18} strokeWidth={1.9}/><span>このトークでアイデアを詰めてください</span></aside><div className="messages-list">{messages.map(message => message.sender_public_id === me.data?.public_id ? <OutgoingMessage key={message.id} message={message.body} time={relativeTime(message.created_at)}/> : <IncomingMessage key={message.id} name={teamDetail.data?.members.find(member => member.public_id === message.sender_public_id)?.full_name || message.sender_name} message={message.body} time={relativeTime(message.created_at)}/>)}{!messages.length && <EmptyState title="トークを始めましょう" detail="最初のメッセージを送るとチームに通知されます。"/>}</div></>}</>);
}
