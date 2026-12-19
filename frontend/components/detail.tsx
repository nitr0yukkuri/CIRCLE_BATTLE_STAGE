"use client";

import type { Idea,Proposal,ProposalReply } from "@/lib/contracts";

import { applicationComment,Avatar,displaySkill,EmptyState,Icon,IdeaImageGallery,ideaAvatarColor,LoadErrorState,LoadingState,relativeTime,replayActionAnimation,TagList } from "./core";

export function IdeaDetailView({ idea, replyCount, isOwner, ownSkill, applicationStatus, applicationPending, onLike, onSave, onJoin, onDirectReply, onOpenAuthor, onEdit, onDelete, onCloseRecruitment, closeRecruitmentPending }: {
  idea: Idea; replyCount: number; isOwner: boolean; ownSkill?: string;
  applicationStatus?: string; applicationPending: boolean; onLike: () => void; onSave: () => void; onJoin: () => void; onDirectReply: () => void;
  onOpenAuthor: () => void; onEdit?: () => void; onDelete?: () => void; onCloseRecruitment?: () => void; closeRecruitmentPending?: boolean;
}) {
  const avatarColor = ideaAvatarColor(idea.id);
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
        <button aria-label="アイデアに返信" onClick={onDirectReply}><Icon name="chat" size={18}/> {replyCount}</button>
        <button className={idea.is_liked ? "liked" : ""} aria-label="いいね" aria-pressed={idea.is_liked} onClick={event => { if (!idea.is_liked) replayActionAnimation(event.currentTarget); onLike(); }}><span className="action-icon action-icon-like" onAnimationEnd={event => event.currentTarget.classList.remove("is-pop")}><Icon name="heart" size={19} filled={idea.is_liked}/></span> {idea.likes}</button>
        {isOwner ? <button className="owner-post-action" aria-label="投稿を編集" onClick={onEdit}><Icon name="edit" size={17}/>編集</button>
          : <button className={idea.is_bookmarked ? "saved" : ""} aria-label="保存" aria-pressed={idea.is_bookmarked} onClick={event => { if (!idea.is_bookmarked) replayActionAnimation(event.currentTarget); onSave(); }}><span className="action-icon action-icon-save" onAnimationEnd={event => event.currentTarget.classList.remove("is-pop")}><Icon name="bookmark" size={18} filled={idea.is_bookmarked}/></span> {idea.is_bookmarked ? "保存済み" : "保存"}</button>}
        {idea.can_delete && onDelete && <button className="owner-post-action delete-post-action" aria-label="投稿を削除" onClick={onDelete}><Icon name="trash" size={17}/>削除</button>}
      </div>
      {isOwner && idea.status === "recruiting" && onCloseRecruitment && <button className="primary-button detail-join recruitment-close-button"
        type="button" disabled={closeRecruitmentPending} onClick={onCloseRecruitment}>募集を終了する</button>}
      {!isOwner && (idea.status === "recruiting" || applicationStatus) && <button
        className={`primary-button detail-join ${applicationStatus === "pending" ? "invite-sent" : ""}`}
        disabled={applicationStatus === "approved" || applicationPending} onClick={onJoin}>
        {applicationStatus === "approved" ? "参加済み" : applicationStatus === "pending" ? "招待取り消し" : "一緒に作りたい"}
      </button>}
    </article>;
}

export function ApplicationCollection({ loading, applications, sentInvitations, onOpen, onWithdraw, onCancelInvitation }: {
  loading: boolean;
  applications: { id: string; idea_id: string; idea_title?: string; message: string; status: string }[];
  sentInvitations: { idea_id: string; idea_title: string; target_id: string; target_name: string; target_skill?: string }[];
  onOpen: (id: string) => void;
  onWithdraw: (id: string) => void;
  onCancelInvitation: (ideaId: string, targetId: string) => void;
}) {
  if (loading) return <LoadingState>保留中の申請を読み込んでいます…</LoadingState>;
  const visibleApplications = applications.filter(application => application.status === "pending");
  if (!visibleApplications.length && !sentInvitations.length) return <EmptyState title="保留中の申請はありません" detail="気になるアイデアの詳細から参加を希望できます。"/>;

  return (
    <div className="application-list">
      {visibleApplications.map(application => <ApplicationRow
        key={application.id}
        application={application}
        onOpen={onOpen}
        onWithdraw={onWithdraw}
      />)}
      {sentInvitations.map(invitation => <SentProposalInvitationRow
        key={`${invitation.idea_id}:${invitation.target_name}`}
        invitation={invitation}
        onOpen={onOpen}
        onCancel={onCancelInvitation}
      />)}
    </div>
  );
}

function SentProposalInvitationRow({ invitation, onOpen, onCancel }: {
  invitation: { idea_id: string; idea_title: string; target_id: string; target_skill?: string };
  onOpen: (id: string) => void;
  onCancel: (ideaId: string, targetId: string) => void;
}) {
  const recipient = `匿名ユーザー${invitation.target_skill ? `・${displaySkill(invitation.target_skill)}` : ""}を招待中`;
  return (
    <article className="application-row" tabIndex={0} aria-label={`${invitation.idea_title}の詳細を開く`}
      onClick={event => {
        if ((event.target as HTMLElement).closest(".decline-button")) return;
        onOpen(invitation.idea_id);
      }}
      onKeyDown={event => {
        if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        onOpen(invitation.idea_id);
      }}>
      <div className="application-row-copy">
        <b>{invitation.idea_title}</b>
        <span>{recipient}</span>
      </div>
      <button className="decline-button" onClick={event => { event.stopPropagation(); onCancel(invitation.idea_id, invitation.target_id); }}>取り消す</button>
    </article>
  );
}

function ApplicationRow({ application, onOpen, onWithdraw }: {
  application: { id: string; idea_id: string; idea_title?: string; message: string; status: string };
  onOpen: (id: string) => void;
  onWithdraw: (id: string) => void;
}) {
  const comment = applicationComment(application.message);
  return (
    <article className="application-row" tabIndex={0} aria-label={`${application.idea_title ?? "アイデア"}の詳細を開く`}
      onClick={event => {
        if ((event.target as HTMLElement).closest(".decline-button")) return;
        onOpen(application.idea_id);
      }}
      onKeyDown={event => {
        if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        onOpen(application.idea_id);
      }}>
      <div className="application-row-copy">
        <b>{application.idea_title ?? "アイデア"}</b>
        {comment && <span>{comment}</span>}
        <small>確認待ち</small>
      </div>
      {application.status === "pending" && <button className="decline-button" onClick={event => { event.stopPropagation(); onWithdraw(application.id); }}>取り消す</button>}
    </article>
  );
}

export type ProposalInvitationViewState = {
  open: boolean;
  draft: string;
  sentMessage?: string;
};

export function ProposalThread({ proposal, replies, replyError, onRetryReplies, colors, ownName, ownSkill, onReply, onDelete, deletePending, invitations, onOpenInvitation, onChangeInvitationMessage, onSendInvitation, onCancelInvitation }: {
  proposal: Proposal; replies: ProposalReply[]; replyError: Error | null; colors: Map<string, string>;
  onRetryReplies: () => void;
  ownName?: string; ownSkill?: string; onReply: (mentionName?: string) => void;
  onDelete?: () => void;
  deletePending?: boolean;
  invitations: Record<string, ProposalInvitationViewState>;
  onOpenInvitation?: (targetId: string) => void;
  onChangeInvitationMessage?: (targetId: string, message: string) => void;
  onSendInvitation?: (targetId: string) => void;
  onCancelInvitation?: (targetId: string) => void;
}) {
  const own = proposal.author_name === ownName;
  const renderInvitationAction = (targetId: string, authorName: string) => {
    const invitation = invitations[targetId];
    const inviteSent = invitation?.sentMessage !== undefined;
    if (!onOpenInvitation || authorName === ownName) return null;
    return <button className={`reply-action reply-invite-action ${inviteSent ? "is-sent" : ""}`} aria-expanded={invitation?.open ?? false}
      onClick={() => inviteSent ? onCancelInvitation?.(targetId) : onOpenInvitation(targetId)}>
      {inviteSent ? <><Icon name="removeUser" size={13}/>招待取り消し</> : <><Icon name="addUser" size={13}/>招待する</>}
    </button>;
  };
  const renderInvitationDetails = (targetId: string) => {
    const invitation = invitations[targetId];
    if (!invitation) return null;
    const inviteSent = invitation.sentMessage !== undefined;
    return <>
      {invitation.open && <form className="reply-invite-composer" onSubmit={event => { event.preventDefault(); onSendInvitation?.(targetId); }}>
        <label htmlFor={`invite-message-${targetId}`}>招待メッセージ
          <textarea id={`invite-message-${targetId}`} value={invitation.draft} maxLength={40} placeholder="例：フロントやりませんか？" onChange={event => onChangeInvitationMessage?.(targetId, event.target.value)}/>
        </label>
        <div className="reply-invite-footer"><span>{invitation.draft.length}/40</span><button className="reply-invite-cancel" type="button" onClick={() => onCancelInvitation?.(targetId)}>キャンセル</button><button className="reply-invite-send" type="submit">招待を送る</button></div>
      </form>}
      {inviteSent && <p className="reply-invite-confirmation" role="status">招待メッセージ：{invitation.sentMessage || "メッセージなし"}</p>}
    </>;
  };
  return <div className="reply-thread-node reply-thread-root">
    <article className={`reply-card ${replies.length ? "reply-card-has-replies" : ""}`}>
      <Avatar color={colors.get(proposal.author_name)} size="small"/>
      <div className="reply-body">
        <ReplyAuthor own={own} skill={own ? ownSkill : proposal.author_skills?.[0]} time={proposal.created_at}/>
        <button className="reply-message" onClick={() => onReply(proposal.author_name)}>{proposal.body}</button>
        <div className="proposal-actions restored-reply-actions">
          <button className="reply-action" onClick={() => onReply(proposal.author_name)}><Icon name="chat" size={15}/>返信</button>
          {onDelete && <button type="button" className="reply-action owner-post-action delete-post-action"
            onClick={onDelete} disabled={deletePending} aria-label="返信を削除"><Icon name="trash" size={15}/>削除</button>}
          {renderInvitationAction(proposal.id, proposal.author_name)}
        </div>
        {renderInvitationDetails(proposal.id)}
      </div>
    </article>
    {replyError && <LoadErrorState title="この返信のスレッドを読み込めませんでした" error={replyError} onRetry={onRetryReplies}/>}
    {replies.length > 0 && <div className="reply-children">{replies.map(reply => <div className="reply-thread-node" key={reply.id}>
      <article className="reply-card reply-card-nested">
        <Avatar color={colors.get(reply.author_name)} size="small"/>
        <div className="reply-body">
          <ReplyAuthor own={reply.author_name === ownName}
            skill={reply.author_name === ownName ? ownSkill : reply.author_skills?.[0]} time={reply.created_at}/>
          <button className="reply-message" onClick={() => onReply(reply.author_name)}>{reply.body}</button>
          <div className="proposal-actions restored-reply-actions">
            <button className="reply-action" onClick={() => onReply(reply.author_name)}><Icon name="chat" size={13}/>返信</button>
            {renderInvitationAction(reply.id, reply.author_name)}
          </div>
          {renderInvitationDetails(reply.id)}
        </div>
      </article>
    </div>)}</div>}
  </div>;
}

export function ReplyAuthor({ own, skill, time }: { own: boolean; skill?: string; time: string }) {
  return <div className="reply-author">
    <span className="reply-author-identity"><b>{own ? "自分" : "匿名ユーザー"}</b>{skill && <span className="reply-role">{displaySkill(skill)}</span>}</span>
    <span className="reply-time">{relativeTime(time)}</span>
  </div>;
}
