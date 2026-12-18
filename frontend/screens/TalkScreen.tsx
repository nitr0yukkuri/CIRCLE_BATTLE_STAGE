"use client";

import { Fragment } from "react";
import { EmptyState,Icon,IncomingMessage,OutgoingMessage,LoadingState } from "@/components/shared";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

const messageTimeFormatter = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});
const messageDatePartsFormatter = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
const messageDateLabelFormatter = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  year: "numeric",
  month: "long",
  day: "numeric",
});

function messageDateKey(date: Date) {
  const parts = messageDatePartsFormatter.formatToParts(date);
  const part = (type: string) => parts.find(value => value.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function messageDateLabel(date: Date, todayKey: string, yesterdayKey: string) {
  const key = messageDateKey(date);
  if (key === todayKey) return "今日";
  if (key === yesterdayKey) return "昨日";
  return messageDateLabelFormatter.format(date);
}

export function TalkScreen({ state }: { state: Pick<ConnectedPageState, "me" | "teamDetail" | "teamMessages" | "messages"> }) {
  const { me, teamDetail, teamMessages, messages } = state;
  const today = new Date();
  const todayKey = messageDateKey(today);
  const yesterdayKey = messageDateKey(new Date(today.getTime() - 24 * 60 * 60 * 1000));

  return (<>{teamDetail.isPending || teamMessages.isPending ? <LoadingState>トークを読み込んでいます…</LoadingState> : <><aside className="conversation-context"><Icon name="megaphone" size={18} strokeWidth={1.9}/><span>トークの「〜に決定しました」「決定：…」などを記録します</span></aside><div className="messages-list">{messages.map((message, index) => {
    const sentAt = new Date(message.created_at);
    const dateKey = messageDateKey(sentAt);
    const previousMessage = index > 0 ? messages[index - 1] : undefined;
    const previousDateKey = previousMessage ? messageDateKey(new Date(previousMessage.created_at)) : null;
    const sender = message.sender_public_id === me.data?.public_id
      ? <OutgoingMessage message={message.body} time={messageTimeFormatter.format(sentAt)}/>
      : <IncomingMessage name={teamDetail.data?.members.find(member => member.public_id === message.sender_public_id)?.full_name || message.sender_name} message={message.body} time={messageTimeFormatter.format(sentAt)}/>;
    return <Fragment key={message.id}>{dateKey !== previousDateKey && <div className="message-date-separator"><span suppressHydrationWarning>{messageDateLabel(sentAt, todayKey, yesterdayKey)}</span></div>}{sender}</Fragment>;
  })}{!messages.length && <EmptyState title="トークを始めましょう" detail="最初のメッセージを送るとチームに通知されます。"/>}</div></>}</>);
}
