"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { EmptyState, Icon, IncomingMessage, LoadErrorState, LoadingState, OutgoingMessage } from "@/components/shared";
import { errorMessage } from "@/components/core";
import { teamsApi } from "@/lib/api/teams";
import type { ConnectedPageState } from "@/screens/useConnectedPage";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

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

type MessageChange =
  | { kind: "edit"; id: string; body: string }
  | { kind: "delete"; id: string };

export function TalkScreen({ state }: { state: Pick<ConnectedPageState, "me" | "teamDetail" | "teamMessages" | "messages" | "selectedTeamId" | "selectedMessageId" | "screenScrollRef" | "scrollToPosition" | "notify"> }) {
  const { me, teamDetail, teamMessages, messages: recentMessages, selectedTeamId, selectedMessageId, screenScrollRef, scrollToPosition, notify } = state;
  const [guideOpen, setGuideOpen] = useState(false);
  const [editing, setEditing] = useState<{ id: string; body: string } | null>(null);
  const sourceMessageRef = useRef<HTMLDivElement>(null);
  const scrolledToMessage = useRef("");
  const queryClient = useQueryClient();
  const sourceHistory = useQuery({
    queryKey: ["teams", selectedTeamId, "messages", "source", selectedMessageId],
    enabled: Boolean(selectedMessageId && teamMessages.data),
    queryFn: async ({ signal }) => {
      if (!teamMessages.data) return [];
      const history = [];
      let page = teamMessages.data;
      for (;;) {
        history.push(...page.items);
        if (page.items.some(message => message.id === selectedMessageId)) return history.reverse();
        if (!page.next_cursor || signal.aborted) return [];
        page = await teamsApi.teamMessages(selectedTeamId, 100, page.next_cursor, signal);
      }
    },
  });
  const messagesById = new Map((sourceHistory.data ?? []).map(message => [message.id, message]));
  for (const message of recentMessages) messagesById.set(message.id, message);
  const messages = [...messagesById.values()];
  const sourceMessage = messages.find(message => message.id === selectedMessageId);
  const findingSource = Boolean(selectedMessageId && !sourceMessage && sourceHistory.isPending && !teamMessages.isError);
  const sourceUnavailable = Boolean(selectedMessageId && !findingSource && (!sourceMessage || sourceMessage.deleted));
  const canScrollToSource = Boolean(sourceMessage && !sourceMessage.deleted && !teamDetail.isPending);

  useEffect(() => {
    if (teamDetail.isPending || scrolledToMessage.current === selectedMessageId || (!canScrollToSource && !sourceUnavailable)) return;
    const scroll = screenScrollRef.current;
    if (!scroll) return;
    const frame = window.requestAnimationFrame(() => {
      const target = sourceMessageRef.current;
      if (!target && !sourceUnavailable) return;
      const top = target
        ? scroll.scrollTop + target.getBoundingClientRect().top - scroll.getBoundingClientRect().top - 64
        : scroll.scrollHeight;
      scrollToPosition(top);
      if (target) {
        target.focus({ preventScroll: true });
        if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
          target.animate(
            [{ transform: "translateX(0)" }, { transform: "translateX(-3px)" },
              { transform: "translateX(2px)" }, { transform: "translateX(0)" }],
            { duration: 420, easing: "ease-in-out" },
          );
        }
        scrolledToMessage.current = selectedMessageId;
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [canScrollToSource, sourceUnavailable, teamDetail.isPending, selectedMessageId, screenScrollRef, scrollToPosition]);

  const messageChange = useMutation({
    mutationFn: async (change: MessageChange) => {
      if (change.kind === "edit") {
        await teamsApi.editTeamMessage(change.id, change.body);
      } else {
        await teamsApi.deleteTeamMessage(change.id);
      }
    },
    onSuccess: async (_, change) => {
      void queryClient.invalidateQueries({ queryKey: ["teams", selectedTeamId, "decisions"] });
      await queryClient.invalidateQueries({ queryKey: ["teams", selectedTeamId, "messages"] });
      if (change.kind === "edit") setEditing(null);
    },
    onError: error => notify(errorMessage(error)),
  });
  const today = new Date();
  const todayKey = messageDateKey(today);
  const yesterdayKey = messageDateKey(new Date(today.getTime() - 24 * 60 * 60 * 1000));
  const activeEdit = editing && teamDetail.data?.status === "active" && messages.some(message =>
    message.id === editing.id && !message.deleted && message.sender_public_id === me.data?.public_id
  ) ? editing : null;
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
  </div>
  {findingSource && <LoadingState>元のメッセージを探しています…</LoadingState>}
  <div className="messages-list">{messages.map((message, index) => {
    const sentAt = new Date(message.created_at);
    const dateKey = messageDateKey(sentAt);
    const previousMessage = index > 0 ? messages[index - 1] : undefined;
    const previousDateKey = previousMessage ? messageDateKey(new Date(previousMessage.created_at)) : null;
    const ownMessage = message.sender_public_id === me.data?.public_id;
    const canModify = ownMessage && !message.deleted && teamDetail.data?.status === "active";
    const draft = canModify && activeEdit?.id === message.id ? activeEdit : null;
    const editedBody = draft?.body.trim() ?? "";
    const editTooLong = [...editedBody].length > 5000;
    const canSave = Boolean(editedBody) && editedBody !== message.body && !editTooLong && !messageChange.isPending;
    const time = messageTimeFormatter.format(sentAt);
    const sender = ownMessage
      ? <OutgoingMessage message={message.body} time={time}
          editor={draft && <form className="chat-edit-form" onSubmit={event => {
            event.preventDefault();
            if (!canSave) return;
            messageChange.mutate({ kind: "edit", id: message.id, body: editedBody });
          }}>
            <div className="chat-bubble chat-edit-field">
              <span aria-hidden="true">{draft.body}{"\u200b"}</span>
              <textarea aria-label="メッセージを編集" value={draft.body} rows={1} required autoFocus
                disabled={messageChange.isPending} onChange={event => setEditing({ id: message.id, body: event.target.value })}/>
            </div>
            {editTooLong && <p className="auth-error" role="alert">メッセージは5000文字以内で入力してください。</p>}
            <div className="chat-edit-actions">
              <button type="button" className="metric-button owner-post-action" disabled={messageChange.isPending} onClick={() => setEditing(null)}>キャンセル</button>
              <button type="submit" className="primary-button" disabled={!canSave}>
                {messageChange.isPending ? "保存中…" : "保存"}
              </button>
            </div>
          </form>}
          actions={canModify && !draft && <>
            <button type="button" className="metric-button owner-post-action" aria-label="メッセージを編集"
              disabled={messageChange.isPending || Boolean(activeEdit)} onClick={() => setEditing({ id: message.id, body: message.body })}>
              <Icon name="edit" size={14}/>編集
            </button>
            <button type="button" className="metric-button owner-post-action delete-post-action" aria-label="メッセージを削除"
              disabled={messageChange.isPending || Boolean(activeEdit)} onClick={() => {
                if (window.confirm("このメッセージを削除しますか？\nこの操作は取り消せません。")) {
                  messageChange.mutate({ kind: "delete", id: message.id });
                }
              }}>
              <Icon name="trash" size={14}/>削除
            </button>
          </>}/>
      : <IncomingMessage name={teamDetail.data?.members.find(member => member.public_id === message.sender_public_id)?.full_name || message.sender_name} message={message.body} time={time}/>;
    return <Fragment key={message.id}>
      {dateKey !== previousDateKey && <div className="message-date-separator"><span suppressHydrationWarning>{messageDateLabel(sentAt, todayKey, yesterdayKey)}</span></div>}
      {message.id === selectedMessageId && !message.deleted
        ? <div ref={sourceMessageRef} tabIndex={-1} className="chat-source-message">{sender}</div>
        : sender}
    </Fragment>;
  })}{!messages.length && !findingSource && <EmptyState title="トークを始めましょう" detail="最初のメッセージを送るとチームに通知されます。"/>}</div>
  {sourceUnavailable && <div className="muted-copy">
    <span role="status">{sourceHistory.isError ? "元のメッセージを読み込めませんでした。" : "元のメッセージは表示できません。"}</span>
    {sourceHistory.isError && <button type="button" className="metric-button" disabled={sourceHistory.isFetching} onClick={() => void sourceHistory.refetch()}>再試行</button>}
  </div>}</>}</>);
}
