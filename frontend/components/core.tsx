"use client";

import { ApiError,sparkApi } from "@/lib/api";
import { isDatabaseQuotaError } from "@/lib/query-polling";
import type { Idea } from "@/lib/contracts";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft,Bell,Bookmark,Check,ChevronDown,ChevronRight,Copy,Heart,Home,Image as ImageIcon,LogOut,Megaphone,MessageCircle,Pencil,Plus,RefreshCw,Reply,Search,Send,Sparkles,Trash2,Upload,UserRound,UserRoundMinus,UserRoundPlus,UsersRound,X } from "lucide-react";
import { useEffect,useId,useLayoutEffect,useRef,useState } from "react";

export const anonymousAvatarPalette = ["#4F46E5", "#0F766E", "#BE185D", "#B45309", "#7C3AED", "#047857", "#0369A1", "#A21CAF"];
const iconComponents = {
  home: Home, search: Search, plus: Plus, group: UsersRound, bell: Bell, reply: Reply, addUser: UserRoundPlus, removeUser: UserRoundMinus, back: ArrowLeft,
  send: Send, chat: MessageCircle, bookmark: Bookmark, heart: Heart, photo: ImageIcon, upload: Upload, spark: Sparkles, close: X, check: Check, copy: Copy, edit: Pencil, trash: Trash2,
  chevronDown: ChevronDown, chevronRight: ChevronRight, refresh: RefreshCw, megaphone: Megaphone, logOut: LogOut,
} as const;
type IconName = keyof typeof iconComponents;

export function paletteIndex(value: string) {
  const hash = [...value].reduce((total, char) => (Math.imul(total, 31) + char.charCodeAt(0)) | 0, 0);
  return (hash >>> 0) % anonymousAvatarPalette.length;
}

export function randomAvatarColor() {
  return anonymousAvatarPalette[Math.floor(Math.random() * anonymousAvatarPalette.length)];
}

export function ideaAvatarColor(ideaId: string) {
  return anonymousAvatarPalette[paletteIndex(ideaId)];
}

export function teamAvatarColor(teamId: string) {
  return anonymousAvatarPalette[paletteIndex(teamId)];
}

export const defaultApplicationMessage = "一緒に作りたいです。参加を希望します。";

export function applicationComment(message?: string | null) {
  const comment = message?.trim() ?? "";
  return comment === defaultApplicationMessage ? "" : comment;
}

export function displaySkill(skill?: string) {
  if (skill === "フロントエンド") return "フロント";
  if (skill === "バックエンド") return "バック";
  return skill;
}

export function Icon({ name, size = 22, filled = false, strokeWidth = 1.8 }: { name: string; size?: number; filled?: boolean; strokeWidth?: number }) {
  const LucideIcon = iconComponents[name as IconName] ?? Sparkles;
  return <LucideIcon size={size} strokeWidth={strokeWidth} fill={filled ? "currentColor" : "none"} aria-hidden="true" />;
}

export function replayActionAnimation(button: HTMLButtonElement) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const icon = button.querySelector<HTMLElement>(".action-icon");
  if (!icon) return;
  icon.classList.remove("is-pop");
  void icon.offsetWidth;
  icon.classList.add("is-pop");
}

export function Header({ title = "waku", onBack, onProfile, profileLabel = "匿", right }: { title?: string; onBack?: () => void; onProfile?: () => void; profileLabel?: string; right?: React.ReactNode }) {
  return <header className="topbar">{onBack && <button className="icon-button back-button" aria-label="戻る" onClick={onBack}><Icon name="back" /></button>}<div className="brand-title">{title}</div><div className="topbar-actions">{right}{onProfile && <button className="profile-button" aria-label="アカウント" onClick={onProfile}>{profileLabel.slice(0, 1)}</button>}</div></header>;
}

export function Tabs({ items, selected, onSelect, className = "" }: { items: string[]; selected: string; onSelect: (value: string) => void; className?: string }) {
  const indicatorKind = className.split(/\s+/).find(value => value === "home-tabs" || value === "team-tabs");
  const hasMovingIndicator = Boolean(indicatorKind);
  const tabsRef = useRef<HTMLDivElement>(null);
  const indicatorRef = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    if (!hasMovingIndicator) return;
    const tabs = tabsRef.current;
    const indicator = indicatorRef.current;
    const activeTab = tabs?.querySelector<HTMLButtonElement>('[role="tab"][aria-selected="true"]');
    if (!tabs || !indicator || !activeTab) return;

    const updateIndicator = () => {
      const tabsRect = tabs.getBoundingClientRect();
      const tabRect = activeTab.getBoundingClientRect();
      const tabsStyle = window.getComputedStyle(tabs);
      const borderLeft = Number.parseFloat(tabsStyle.borderLeftWidth) || 0;
      const borderTop = Number.parseFloat(tabsStyle.borderTopWidth) || 0;
      if (indicatorKind === "team-tabs") {
        indicator.style.width = `${Math.max(0, tabRect.width - 4)}px`;
        indicator.style.height = "2px";
        indicator.style.transform = `translate3d(${tabRect.left - tabsRect.left - borderLeft + 2}px, ${tabRect.bottom - tabsRect.top - borderTop - 1}px, 0)`;
      } else {
        indicator.style.width = `${tabRect.width}px`;
        indicator.style.height = `${tabRect.height}px`;
        indicator.style.transform = `translate3d(${tabRect.left - tabsRect.left - borderLeft}px, ${tabRect.top - tabsRect.top - borderTop}px, 0)`;
      }
    };

    updateIndicator();
    const resizeObserver = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(updateIndicator);
    resizeObserver?.observe(tabs);
    resizeObserver?.observe(activeTab);
    window.addEventListener("resize", updateIndicator);
    let readyFrame = 0;
    if (!indicator.classList.contains("is-ready")) {
      readyFrame = window.requestAnimationFrame(() => {
        indicator.classList.add("is-ready");
        tabs.classList.add("has-moving-indicator");
      });
    }

    return () => {
      resizeObserver?.disconnect();
      window.removeEventListener("resize", updateIndicator);
      if (readyFrame) window.cancelAnimationFrame(readyFrame);
    };
  }, [hasMovingIndicator, indicatorKind, selected]);

  function selectTab(item: string) {
    if (hasMovingIndicator) {
      indicatorRef.current?.classList.add("is-ready");
      tabsRef.current?.classList.add("has-moving-indicator");
    }
    onSelect(item);
  }

  return <div ref={tabsRef} className={`tabs ${className}`.trim()} role="tablist">
    {hasMovingIndicator && <span ref={indicatorRef} className={`tabs-moving-indicator ${indicatorKind === "team-tabs" ? "team-tab-indicator" : "home-tab-indicator"}`} aria-hidden="true"/>}
    {items.map(item => <button key={item} role="tab" aria-selected={selected === item} className={`tab ${selected === item ? "is-selected" : ""}`} onClick={() => selectTab(item)}>{item}</button>)}
  </div>;
}

export function Avatar({ color, label, size = "medium" }: { color?: string; label?: string; size?: "small" | "medium" | "large" }) {
  return <span className={`avatar avatar-${size}`} style={color ? { backgroundColor: color, color: "#fff" } : undefined}>
    {label || <UserRound className="avatar-person" aria-hidden="true" strokeWidth={2.1}/>}
  </span>;
}

export function RandomAnonymousAvatar({ size = "medium" }: { size?: "small" | "medium" | "large" }) {
  const instanceId = useId();
  const [color, setColor] = useState(() => anonymousAvatarPalette[paletteIndex(instanceId)]);
  useEffect(() => setColor(randomAvatarColor()), []);
  return <Avatar color={color} size={size}/>;
}

export function IdeaImageGallery({ idea }: { idea: Idea }) {
  if (!idea.image_positions.length) return null;
  return <div className="idea-image-gallery">{[...idea.image_positions].sort((a, b) => a - b).map(position =>
    <IdeaGalleryImage key={position} ideaId={idea.id} title={idea.title} position={position}/>)}</div>;
}

function IdeaGalleryImage({ ideaId, title, position }: { ideaId: string; title: string; position: number }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const image = useQuery({
    queryKey: ["ideas", ideaId, "signed-image", position],
    queryFn: () => sparkApi.ideaImageUrl(ideaId, position),
    staleTime: 50 * 60 * 1000,
  });
  const url = image.data?.signed_url;
  if ((!url && image.isError) || (url && failedUrl === url)) {
    return <div className="idea-gallery-status" role="alert">画像を読み込めませんでした。
      <button type="button" className="text-link" disabled={image.isFetching} onClick={() => {
        setFailedUrl(null);
        void image.refetch();
      }}>再試行</button>
    </div>;
  }
  if (!url) return <div className="idea-gallery-status" role="status">画像を読み込んでいます…</div>;
  return <img src={url} alt={`${title} の画像 ${position + 1}`} loading="lazy" onError={() => setFailedUrl(url)}/>;
}

export function relativeTime(value: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  if (minutes < 1) return "たった今";
  if (minutes < 60) return `${minutes}分前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}時間前`;
  return `${Math.floor(hours / 24)}日前`;
}

export function TagList({ tags }: { tags: string[] }) {
  return <div className="tag-row">{tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>;
}

export function LoadingState({ children }: { children: React.ReactNode }) {
  return <p className="loading-state">{children}</p>;
}

export function FeedCard({ idea, onOpen, onDirectReply, onLike, onSave, onEdit, onDelete, onCloseRecruitment, closeRecruitmentPending, currentUserId, ownSkill }: {
  idea: Idea; onOpen: () => void; onDirectReply: () => void; onLike: () => void; onSave: () => void; onEdit?: () => void; onDelete?: () => void;
  onCloseRecruitment?: () => void; closeRecruitmentPending?: boolean;
  currentUserId?: string; ownSkill?: string;
}) {
  const own = Boolean(currentUserId && currentUserId === idea.author_public_id);
  const skill = own ? ownSkill : idea.author_skills?.[0];
  const statusLabel = idea.status === "recruiting" ? "募集中" : idea.status === "draft" ? "下書き" : idea.status === "archived" ? "アーカイブ" : "募集終了";
  return <article className="idea-card" tabIndex={0} aria-label={`${idea.title} の詳細を開く`} onClick={onOpen} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); onOpen(); } }}>
    <div className="idea-meta"><Avatar color={ideaAvatarColor(idea.id)} size="small"/><span className="anonymous-name author-identity"><span>{own ? "自分" : "匿名ユーザー"}</span>{skill && <span className="author-role">{displaySkill(skill)}</span>}</span><span className="idea-time">{relativeTime(idea.created_at)}</span><span className={`status-badge ${idea.status !== "recruiting" ? "status-closed" : ""}`}>{statusLabel}</span></div>
    <button className="card-title-button" onClick={event => { event.stopPropagation(); onOpen(); }}><h2>{idea.title}</h2></button>
    <p className="idea-description">{idea.description}</p>
    <IdeaImageGallery idea={idea}/>
    <TagList tags={idea.tags}/>
    <div className="idea-actions">
      <button className="metric-button" onClick={event => { event.stopPropagation(); onDirectReply(); }} aria-label="アイデアに返信"><Icon name="chat" size={16}/>{idea.proposals}</button>
      <button className={`metric-button ${idea.is_liked ? "liked" : ""}`} onClick={event => { event.stopPropagation(); if (!idea.is_liked) replayActionAnimation(event.currentTarget); onLike(); }} aria-label="いいね" aria-pressed={idea.is_liked}><span className="action-icon action-icon-like" onAnimationEnd={event => event.currentTarget.classList.remove("is-pop")}><Icon name="heart" size={18} filled={idea.is_liked}/></span>{idea.likes}</button>
      {own ? <button className="metric-button owner-post-action" onClick={event => { event.stopPropagation(); onEdit?.(); }} aria-label="投稿を編集"><Icon name="edit" size={16}/>編集</button>
        : <button className={`metric-button ${idea.is_bookmarked ? "saved" : ""}`} onClick={event => { event.stopPropagation(); if (!idea.is_bookmarked) replayActionAnimation(event.currentTarget); onSave(); }} aria-label="保存" aria-pressed={idea.is_bookmarked}><span className="action-icon action-icon-save" onAnimationEnd={event => event.currentTarget.classList.remove("is-pop")}><Icon name="bookmark" size={17} filled={idea.is_bookmarked}/></span>{idea.is_bookmarked ? "保存済み" : "保存"}</button>}
      {idea.can_delete && onDelete && <button className="metric-button owner-post-action delete-post-action" onClick={event => { event.stopPropagation(); onDelete(); }} aria-label="投稿を削除"><Icon name="trash" size={16}/>削除</button>}
    </div>
    {own && idea.status === "recruiting" && onCloseRecruitment && <button className="primary-button detail-join recruitment-close-button"
      type="button" disabled={closeRecruitmentPending} onClick={event => { event.stopPropagation(); onCloseRecruitment(); }}>
      募集を終了する
    </button>}
  </article>;
}

export function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="empty-state"><span><Icon name="search" size={32}/></span><b>{title}</b><p>{detail}</p></div>;
}

export function LoadErrorState({ title, error, onRetry, retrying = false }: { title: string; error?: unknown; onRetry: () => void; retrying?: boolean }) {
  const guidance = isDatabaseQuotaError(error)
    ? "データベースの1日の利用上限に達しました。日本時間の午前9時以降に再試行してください。"
    : error instanceof ApiError && error.status === 401
    ? "ログインし直してから再度お試しください。"
    : error instanceof ApiError && error.status === 403
      ? "この情報を閲覧する権限を確認してください。"
      : "通信状況を確認して、もう一度お試しください。";
  return <div className="load-error-state" role="alert">
    <b>{title}</b><p>{guidance}</p>
    <button type="button" className="text-link" disabled={retrying} onClick={onRetry}>{retrying ? "再試行中…" : "再試行"}</button>
  </div>;
}



export function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : "時間をおいてもう一度お試しください。";
}
