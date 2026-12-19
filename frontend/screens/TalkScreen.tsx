"use client";

import { Fragment,useState } from "react";
import { EmptyState,Icon,IncomingMessage,OutgoingMessage,LoadErrorState,LoadingState } from "@/components/shared";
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
  const [guideOpen, setGuideOpen] = useState(false);
  const today = new Date();
  const todayKey = messageDateKey(today);
  const yesterdayKey = messageDateKey(new Date(today.getTime() - 24 * 60 * 60 * 1000));
  const retry = () => { void teamDetail.refetch(); void teamMessages.refetch(); };
  const retrying = teamDetail.isFetching || teamMessages.isFetching;

  if (teamDetail.isLoadingError || teamMessages.isLoadingError) {
    return <LoadErrorState title="トークを読み込めませんでした" error={teamDetail.error ?? teamMessages.error} onRetry={retry} retrying={retrying}/>;
  }

  return (<>{teamDetail.isPending || teamMessages.isPending ? <LoadingState>トークを読み込んでいます…</LoadingState> : <>
  {(teamDetail.isRefetchError || teamMessages.isRefetchError) && <LoadErrorState title="トークの最新情報を取得できませんでした" error={teamDetail.error ?? teamMessages.error} onRetry={retry} retrying={retrying}/>}
  <div className={`conversation-context ${guideOpen ? "is-open" : ""}`}>
    <button className="conversation-context-toggle" type="button" aria-expanded={guideOpen} aria-controls="conversation-context-description" onClick={() => setGuideOpen(open => !open)}>
      <Icon name="megaphone" size={18} strokeWidth={1.9}/>
      <span>グループの使い方</span>
      <span className="conversation-context-chevron"><Icon name="chevronRight" size={16}/></span>
    </button>
    <div className={`conversation-context-body ${guideOpen ? "is-open" : ""}`} id="conversation-context-description" aria-hidden={!guideOpen}>
      <div className="conversation-context-body-inner">
        <p>このトークでアイデアを詰めていきましょう。</p>
        <p>「<strong>決定</strong>」や「<strong>確定</strong>」を使った明確な決定の発言を自動で検出し、決定事項として保存します。質問や検討中などは対象外です。</p>
        <p>決定事項をもとに最終要約を作成できます。開発用AIへ引き継ぐ際にご活用ください。</p>
        <p>決定事項の確認・取り消しや、最終要約の作成はまとめタブから行えます。</p>
      </div>
    </div>
  </div><div className="messages-list">{messages.map((message, index) => {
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
