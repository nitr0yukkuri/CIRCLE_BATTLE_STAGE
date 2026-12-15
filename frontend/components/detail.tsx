"use client";

import type { Idea,Proposal,ProposalReply } from "@/lib/contracts";
import { useState } from "react";

import { Avatar,displaySkill,EmptyState,Icon,IdeaImageGallery,LoadingState,randomAvatarColor,relativeTime,TagList } from "./core";

export function IdeaDetailView({ idea, replyCount, isOwner, ownSkill, applicationStatus, applicationPending, onLike, onSave, onJoin, onDirectReply, onOpenAuthor }: {
  idea: Idea; replyCount: number; isOwner: boolean; ownSkill?: string;
  applicationStatus?: string; applicationPending: boolean; onLike: () => void; onSave: () => void; onJoin: () => void; onDirectReply: () => void;
  onOpenAuthor: () => void;
}) {
  const [avatarColor] = useState(randomAvatarColor);
  const statusLabel = idea.status === "recruiting" ? "募集中" : idea.status === "draft" ? "下書き" : idea.status === "archived" ? "アーカイブ" : "募集終了";
  const skill = isOwner ? ownSkill : idea.author_skills?.[0];
  const Author = isOwner ? "span" : "button";
  return <article className="detail-card">
      <div className="detail-author"><Avatar color={avatarColor} size="small"/>
        <Author className="detail-author-identity" onClick={isOwner ? undefined : onOpenAuthor}>
          <span>{isOwner ? "自分" : "匿名ユーザー"}</span>{skill && <span className="author-role">{displaySkill(skill)}</span>}
        </Author>
        <span className="detail-time">{relativeTime(idea.created_at)}</span><span className={`status-badge ${idea.status !== "recruiting" ? "status-closed" : ""}`}>{statusLabel}</span>
      </div>
      <h1>{idea.title}</h1>
      <p className="detail-description">{idea.description}</p>
      <IdeaImageGallery idea={idea}/>
      <TagList tags={idea.tags}/>
      <div className="detail-stats">
        <button aria-label="アイデアに返信" onClick={onDirectReply}><Icon name="chat" size={16}/> {replyCount}</button>
        <button className={idea.is_liked ? "liked" : ""} aria-label="いいね" aria-pressed={idea.is_liked} onClick={onLike}><Icon name="heart" size={17} filled={idea.is_liked}/> {idea.likes}</button>
        <button className={idea.is_bookmarked ? "saved" : ""} aria-label="保存" aria-pressed={idea.is_bookmarked} onClick={onSave}><Icon name="bookmark" size={16} filled={idea.is_bookmarked}/> {idea.is_bookmarked ? "保存済み" : "保存"}</button>
      </div>
      {!isOwner && (idea.status === "recruiting" || applicationStatus) && <button
        className={`primary-button detail-join ${applicationStatus === "pending" ? "invite-sent" : ""}`}
        disabled={applicationStatus === "approved" || applicationPending} onClick={onJoin}>
        {applicationStatus === "approved" ? "参加済み" : applicationStatus === "pending" ? "招待取り消し" : "一緒に作りたい"}
      </button>}
    </article>;
}

export function ApplicationCollection({ loading, applications, onOpen, onWithdraw }: { loading: boolean; applications: { id: string; idea_id: string; idea_title?: string; message: string; status: string }[]; onOpen: (id: string) => void; onWithdraw: (id: string) => void }) {
  if (loading) return <LoadingState>参加申請を読み込んでいます…</LoadingState>;
  const visibleApplications = applications.filter(application => application.status !== "approved");
  if (!visibleApplications.length) return <EmptyState title="参加申請はありません" detail="承認された申請はここから消えます。気になるアイデアの詳細から参加を希望できます。"/>;
  return <div className="application-list">{visibleApplications.map(application => <article className="application-row" key={application.id}><button onClick={() => onOpen(application.idea_id)}><b>{application.idea_title ?? "アイデア"}</b><span>{application.message}</span><small>状態：{application.status === "pending" ? "確認待ち" : application.status === "approved" ? "承認済み" : application.status === "rejected" ? "見送り" : "取り消し済み"}</small></button>{application.status === "pending" && <button className="decline-button" onClick={() => onWithdraw(application.id)}>取り消す</button>}</article>)}</div>;
}

export function OwnerApplications({ loading, applications, onApprove, onReject }: { loading: boolean; applications: { id: string; user_name?: string; message: string; status: string }[]; onApprove: (id: string) => void; onReject: (id: string) => void }) {
  const pending = applications.filter(application => application.status === "pending");
  return <section className="owner-applications"><div className="reply-heading"><h2>参加申請</h2><span>{pending.length}件</span></div>{loading ? <LoadingState>申請を読み込んでいます…</LoadingState> : pending.length ? pending.map(application => <article className="application-row" key={application.id}><div><b>{application.user_name ?? "匿名ユーザー"}</b><span>{application.message || "一緒に作りたい"}</span></div><div className="invite-actions"><button className="accept-button" onClick={() => onApprove(application.id)}>承認</button><button className="decline-button" onClick={() => onReject(application.id)}>見送り</button></div></article>) : <p className="muted-copy">新しい参加申請はありません。</p>}</section>;
}

export function ProposalThread({ proposal, replies, replyError, colors, ownName, ownSkill, onReply, onAdopt }: {
  proposal: Proposal; replies: ProposalReply[]; replyError: Error | null; colors: Map<string, string>;
  ownName?: string; ownSkill?: string; onReply: (mentionName?: string) => void; onAdopt?: () => void;
}) {
  const own = proposal.author_name === ownName;
  return <div className="reply-thread-node reply-thread-root">
    <article className={`reply-card ${replies.length ? "reply-card-has-replies" : ""}`}>
      <Avatar color={colors.get(proposal.author_name)} size="small"/>
      <div className="reply-body">
        <ReplyAuthor own={own} skill={own ? ownSkill : proposal.author_skills?.[0]} time={proposal.created_at}/>
        <button className="reply-message" onClick={() => onReply(proposal.author_name)}>{proposal.body}</button>
        <div className="proposal-actions restored-reply-actions">
          <button className="reply-action" onClick={() => onReply(proposal.author_name)}><Icon name="chat" size={14}/>返信</button>
          {onAdopt && <button className="reply-action" disabled={Boolean(proposal.adopted_at)} onClick={onAdopt}>
            {proposal.adopted_at ? "採用済み" : "採用する"}
          </button>}
        </div>
      </div>
    </article>
    {replyError && <p className="muted-copy">この返信のスレッドを読み込めませんでした。</p>}
    {replies.length > 0 && <div className="reply-children">{replies.map(reply => <div className="reply-thread-node" key={reply.id}>
      <article className="reply-card reply-card-nested">
        <Avatar color={colors.get(reply.author_name)} size="small"/>
        <div className="reply-body">
          <ReplyAuthor own={reply.author_name === ownName}
            skill={reply.author_name === ownName ? ownSkill : reply.author_skills?.[0]} time={reply.created_at}/>
          <button className="reply-message" onClick={() => onReply(reply.author_name)}>{reply.body}</button>
          <div className="proposal-actions restored-reply-actions">
            <button className="reply-action" onClick={() => onReply(reply.author_name)}><Icon name="chat" size={12}/>返信</button>
          </div>
        </div>
      </article>
    </div>)}</div>}
  </div>;
}

export function ReplyAuthor({ own, skill, time }: { own: boolean; skill?: string; time: string }) {
  return <div className="reply-author">
    <span className="reply-author-identity"><b>{own ? "あなた" : "匿名ユーザー"}</b>{skill && <span className="reply-role">{displaySkill(skill)}</span>}</span>
    <span className="reply-time">{relativeTime(time)}</span>
  </div>;
}
