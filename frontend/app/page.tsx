"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { ArrowLeft, Bell, Bookmark, ChevronDown, ChevronRight, Heart, Home, Megaphone, MessageCircle, Plus, RefreshCw, Reply, Search, Send, Sparkles, Upload, UserRound, UserRoundPlus, UsersRound, X } from "lucide-react";

type Page = "home" | "search" | "post" | "notifications" | "groups" | "account" | "myPosts" | "savedPosts" | "detail" | "talk" | "summary" | "userProfile" | "login";
type Idea = { id: number; isOwn: boolean; title: string; description: string; tags: string[]; likes: number; replies: number; status: string; time: string; skill?: string };
type IdeaReply = { id: string; ideaId: number; authorId: string; parentId?: string; name: string; message: string; time: string; skill?: string };

const startingIdeas: Idea[] = [
  { id: 1, isOwn: true, title: "過去の自分と戦うゲーム", description: "昔の自分と対戦しながら成長できるゲームを作りたい。毎日の記録から、昨日の自分を少しずつ超えていくゲームです。", tags: ["ゲーム", "Unity"], likes: 24, replies: 2, status: "募集中", time: "8時間前" },
  { id: 2, isOwn: false, title: "AIで勉強を続けるアプリ", description: "今日の予定に合わせて、無理のない学習計画を提案してくれるアプリ。", tags: ["AI", "Web"], likes: 18, replies: 3, status: "募集中", time: "5時間前", skill: "フロントエンド" },
  { id: 3, isOwn: false, title: "学校の空き時間マップ", description: "教室や自習スペースの混み具合を共有して、すきま時間をもっと便利に。", tags: ["IoT", "Web"], likes: 12, replies: 2, status: "募集中", time: "昨日", skill: "インフラ" }
];

const tagOptions = ["IoT", "ゲーム", "Web", "AI", "Unity", "デザイン"];
const anonymousAvatarPalette = ["#4F46E5", "#0F766E", "#BE185D", "#B45309", "#7C3AED", "#047857", "#0369A1", "#A21CAF"];
const iconComponents = {
  home: Home,
  search: Search,
  plus: Plus,
  group: UsersRound,
  user: UserRound,
  bell: Bell,
  reply: Reply,
  addUser: UserRoundPlus,
  back: ArrowLeft,
  send: Send,
  chat: MessageCircle,
  bookmark: Bookmark,
  heart: Heart,
  upload: Upload,
  spark: Sparkles,
  close: X,
  chevronDown: ChevronDown,
  chevronRight: ChevronRight,
  refresh: RefreshCw,
} as const;
type IconName = keyof typeof iconComponents;

function avatarColorForIdea(ideaId: number) {
  return anonymousAvatarPalette[(Math.abs(ideaId * 3 + 1)) % anonymousAvatarPalette.length];
}

function displaySkill(skill?: string) {
  if (skill === "フロントエンド") return "フロント";
  if (skill === "バックエンド") return "バック";
  return skill;
}

function Icon({ name, size = 22, filled = false, strokeWidth = 1.8 }: { name: IconName; size?: number; filled?: boolean; strokeWidth?: number }) {
  const LucideIcon = iconComponents[name];
  return <LucideIcon size={size} strokeWidth={strokeWidth} fill={filled ? "currentColor" : "none"} aria-hidden="true" />;
}

function Header({ title = "waku", onBack, onProfile, right }: { title?: string; onBack?: () => void; onProfile?: () => void; right?: React.ReactNode }) {
  return <header className="topbar">
    {onBack ? <button className="icon-button back-button" aria-label="戻る" onClick={onBack}><Icon name="back" /></button> : null}
    <div className="brand-title">{title}</div>
    <div className="topbar-actions">{right}{onProfile ? <button className="profile-button" aria-label="アカウント" onClick={onProfile}>匿</button> : null}</div>
  </header>;
}

function Tabs({ items, selected, onSelect, className = "" }: { items: string[]; selected: string; onSelect: (value: string) => void; className?: string }) {
  return <div className={`tabs ${className}`.trim()} role="tablist">{items.map(item => <button key={item} role="tab" aria-selected={selected === item} className={`tab ${selected === item ? "is-selected" : ""}`} onClick={() => onSelect(item)}>{item}</button>)}</div>;
}

function Avatar({ label = "", color, anonymous = false, size = "medium" }: { label?: string; color?: string; anonymous?: boolean; size?: "small" | "medium" | "large" }) {
  return <span className={`avatar avatar-${size}`} style={color ? { backgroundColor: color, color: "#fff" } : undefined}>{anonymous ? <UserRound className="avatar-person" aria-hidden="true" strokeWidth={2.1} /> : label || <span className="avatar-dot" />}</span>;
}

function FeedCard({ idea, onOpen, onDirectReply, onJoin, liked, saved, inviteSent, onLike, onSave, showJoin = true }: { idea: Idea; onOpen: () => void; onDirectReply: () => void; onJoin: () => void; liked: boolean; saved: boolean; inviteSent: boolean; onLike: () => void; onSave: () => void; showJoin?: boolean }) {
  return <article className="idea-card" tabIndex={0} aria-label={`${idea.title} の詳細を開く`} onClick={onOpen} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); onOpen(); } }}>
    <div className="idea-meta"><Avatar anonymous color={avatarColorForIdea(idea.id)} size="small" /><span className="anonymous-name author-identity"><span>{idea.isOwn ? "自分" : "匿名ユーザー"}</span>{!idea.isOwn && idea.skill && <span className="author-role">{displaySkill(idea.skill)}</span>}</span><span className="idea-time">{idea.time}</span><span className="status-badge">{idea.status}</span></div>
    <button className="card-title-button" onClick={event => { event.stopPropagation(); onOpen(); }}><h2>{idea.title}</h2></button>
    <p className="idea-description">{idea.description}</p>
    <div className="tag-row">{idea.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>
    <div className="idea-actions">
      <button className="metric-button" onClick={event => { event.stopPropagation(); onDirectReply(); }} aria-label="アイデアに返信"><Icon name="chat" size={15} />{idea.replies}</button>
      <button className={`metric-button ${liked ? "liked" : ""}`} onClick={event => { event.stopPropagation(); onLike(); }} aria-label="いいね" aria-pressed={liked}><Icon name="heart" size={17} filled={liked} />{idea.likes + (liked ? 1 : 0)}</button>
      <button className={`metric-button ${saved ? "saved" : ""}`} onClick={event => { event.stopPropagation(); onSave(); }} aria-label="保存" aria-pressed={saved}><Icon name="bookmark" size={16} filled={saved} />{saved ? "保存済み" : "保存"}</button>
    </div>
    {showJoin && <button className={`primary-button card-join ${inviteSent ? "invite-sent" : ""}`} aria-label={inviteSent ? "招待を取り消す" : "一緒に作りたい"} onClick={event => { event.stopPropagation(); onJoin(); }}>{inviteSent ? "招待取り消し" : "一緒に作りたい"}</button>}
  </article>;
}

export default function App() {
  const [page, setPage] = useState<Page>("home");
  const [detailReturnPage, setDetailReturnPage] = useState<Page>("home");
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authPending, setAuthPending] = useState(false);
  const [authError, setAuthError] = useState("");
  const [ideas, setIdeas] = useState(startingIdeas);
  const [selectedIdeaId, setSelectedIdeaId] = useState(startingIdeas[0].id);
  const [ideaReplies, setIdeaReplies] = useState<IdeaReply[]>([
    { id: "reply-1", ideaId: 1, authorId: "member-a", name: "匿名ユーザー", message: "成長度合いをグラフで見たいな", time: "12:04", skill: "フロントエンド" },
    { id: "reply-2", ideaId: 1, authorId: "member-b", parentId: "reply-1", name: "匿名ユーザー", message: "それいいね。記録を見返せると続きそう！", time: "12:06", skill: "バックエンド" },
    { id: "reply-3", ideaId: 1, authorId: "member-a", name: "匿名ユーザー", message: "おもしろそう！FPSならやる", time: "12:08", skill: "フロントエンド" }
  ]);
  const [homeTab, setHomeTab] = useState("おすすめ");
  const [query, setQuery] = useState("");
  const [groupQuery, setGroupQuery] = useState("");
  const [skill, setSkill] = useState("バックエンド");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [likedIds, setLikedIds] = useState<number[]>([]);
  const [savedIds, setSavedIds] = useState<number[]>([]);
  const [toast, setToast] = useState("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [draftTags, setDraftTags] = useState<string[]>([]);
  const [reply, setReply] = useState("");
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [focusReplyOnDetailOpen, setFocusReplyOnDetailOpen] = useState(false);
  const [messages, setMessages] = useState(["そうそう。毎日少しずつ成長するイメージ！"]);
  const [chatInput, setChatInput] = useState("");
  const [responded, setResponded] = useState<Record<string, string>>({});
  const [sentInviteIds, setSentInviteIds] = useState<number[]>([]);
  const [showTeamMembers, setShowTeamMembers] = useState(false);
  const [activeProfileName, setActiveProfileName] = useState("匿名ユーザー");
  const [activeProfileIsAnonymous, setActiveProfileIsAnonymous] = useState(true);
  const [activeProfileSkills, setActiveProfileSkills] = useState<string[]>([]);
  const [accountReturnPage, setAccountReturnPage] = useState<Page>("home");
  const [profileReturnPage, setProfileReturnPage] = useState<Page>("notifications");
  const [uploadedImage, setUploadedImage] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const replyInputRef = useRef<HTMLInputElement>(null);
  const teamMembersToggleRef = useRef<HTMLButtonElement>(null);
  const teamMembersPopoverRef = useRef<HTMLDivElement>(null);
  const activeIdea = ideas.find(idea => idea.id === selectedIdeaId) ?? ideas[0];
  const activeReplies = useMemo(() => ideaReplies.filter(item => item.ideaId === selectedIdeaId), [ideaReplies, selectedIdeaId]);
  const replyTarget = replyingToId ? activeReplies.find(item => item.id === replyingToId) : undefined;
  const replyAvatarColors = useMemo(() => {
    const colors = new Map<string, string>();
    const threadOffset = Math.abs(selectedIdeaId * 5 + 2) % anonymousAvatarPalette.length;
    activeReplies.forEach(item => {
      if (!colors.has(item.authorId)) colors.set(item.authorId, anonymousAvatarPalette[(threadOffset + colors.size) % anonymousAvatarPalette.length]);
    });
    return colors;
  }, [activeReplies, selectedIdeaId]);
  const selfAvatarColor = replyAvatarColors.get("self") ?? anonymousAvatarPalette[(Math.abs(selectedIdeaId * 5 + 2) + replyAvatarColors.size) % anonymousAvatarPalette.length];
  const repliesByParent = useMemo(() => {
    const grouped = new Map<string | null, IdeaReply[]>();
    activeReplies.forEach(item => {
      const parentId = item.parentId ?? null;
      const siblings = grouped.get(parentId) ?? [];
      siblings.push(item);
      grouped.set(parentId, siblings);
    });
    return grouped;
  }, [activeReplies]);
  const userRootReplyCounts = useMemo(() => {
    const counts = new Map<number, number>();
    ideaReplies.forEach(item => {
      if (item.authorId === "self" && !item.parentId) {
        counts.set(item.ideaId, (counts.get(item.ideaId) ?? 0) + 1);
      }
    });
    return counts;
  }, [ideaReplies]);
  const replyCountForIdea = (idea: Idea) => {
    const initialCount = startingIdeas.find(item => item.id === idea.id)?.replies ?? idea.replies;
    return initialCount + (userRootReplyCounts.get(idea.id) ?? 0);
  };
  const renderReplyTree = (parentId: string | null, depth = 0): React.ReactNode => (repliesByParent.get(parentId) ?? []).map(item => {
    const hasReplies = (repliesByParent.get(item.id)?.length ?? 0) > 0;
    return (
      <div className={`reply-thread-node ${depth === 0 ? "reply-thread-root" : ""}`} key={item.id}>
        <ReplyCard name={item.name} skill={item.name === "匿名ユーザー" ? item.skill : undefined} message={item.message} time={item.time} avatarColor={replyAvatarColors.get(item.authorId) ?? selfAvatarColor} nested={depth > 0} hasReplies={hasReplies} onReply={() => startReply(item)} />
        {hasReplies && <div className="reply-children">{renderReplyTree(item.id, depth + 1)}</div>}
      </div>
    );
  });

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setAuthReady(true); return; }

    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) { setIsAuthenticated(Boolean(session?.user)); setAuthReady(true); }
    });
    void supabase.auth.getUser().then(({ data }) => {
      if (active) { setIsAuthenticated(Boolean(data.user)); setAuthReady(true); }
    }).catch(() => { if (active) setAuthReady(true); });
    return () => { active = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get("auth");
    if (result === "error") { setAuthError("ログインできませんでした。もう一度お試しください。"); setPage("login"); }
    if (result === "success") setPage("account");
    if (result) { url.searchParams.delete("auth"); window.history.replaceState(null, "", url.pathname + url.search + url.hash); }
  }, []);

  useEffect(() => {
    if (page !== "detail" || !focusReplyOnDetailOpen) return;
    replyInputRef.current?.focus();
    setFocusReplyOnDetailOpen(false);
  }, [page, focusReplyOnDetailOpen]);

  useEffect(() => {
    if (!showTeamMembers || (page !== "talk" && page !== "summary")) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (teamMembersToggleRef.current?.contains(target) || teamMembersPopoverRef.current?.contains(target))) return;
      setShowTeamMembers(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [page, showTeamMembers]);

  async function signInWithMicrosoft() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setAuthError("ログインの準備ができていません。時間をおいてお試しください。"); return; }
    setAuthError(""); setAuthPending(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "azure",
        options: {
          scopes: "email",
          redirectTo: `${window.location.origin}/auth/callback`,
        },
      });
      if (error) { setAuthError("ログインを開始できませんでした。もう一度お試しください。"); setAuthPending(false); }
    } catch {
      setAuthError("ログインを開始できませんでした。通信状況を確認してください。"); setAuthPending(false);
    }
  }

  async function signOut() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setPage("login"); return; }
    setAuthPending(true);
    try {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) { notify("ログアウトできませんでした"); return; }
      setIsAuthenticated(false); setAuthError(""); setPage("login");
    } catch {
      notify("ログアウトできませんでした");
    } finally {
      setAuthPending(false);
    }
  }

  const notify = (message: string) => {
    setToast(message);
    window.setTimeout(() => setToast(""), 2600);
  };
  const openPage = (next: Page) => { if (next === "detail") setDetailReturnPage(page); else setReplyingToId(null); setPage(next); setToast(""); };
  const openAccount = () => { setAccountReturnPage(page); openPage("account"); };
  const openAnonymousProfile = (name = "匿名ユーザー", skills: string[] = ["バックエンド"]) => { setActiveProfileName(name); setActiveProfileIsAnonymous(true); setActiveProfileSkills(skills); setProfileReturnPage(page); openPage("userProfile"); };
  const openTeamMemberProfile = (name: string, skills: string[]) => { setActiveProfileName(name); setActiveProfileIsAnonymous(false); setActiveProfileSkills(skills); setProfileReturnPage(page); openPage("userProfile"); };
  const homeIdeas = useMemo(() => [...ideas].sort((a, b) => homeTab === "新着" ? b.id - a.id : b.likes - a.likes).slice(0, 3), [ideas, homeTab]);
  const searchResults = useMemo(() => {
    const searched = ideas.filter(idea => `${idea.title} ${idea.description} ${idea.tags.join(" ")}`.toLowerCase().includes(query.trim().toLowerCase()));
    return selectedTags.length ? searched.filter(idea => selectedTags.every(tag => idea.tags.includes(tag))) : searched;
  }, [ideas, query, selectedTags]);
  const hasSearchCriteria = query.trim().length > 0 || selectedTags.length > 0;
  const toggle = (value: string, values: string[], setValues: (next: string[]) => void) => setValues(values.includes(value) ? values.filter(item => item !== value) : [...values, value]);
  const toggleLike = (id: number) => setLikedIds(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]);
  const toggleSave = (id: number) => setSavedIds(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]);
  const openIdea = (idea: Idea) => { setSelectedIdeaId(idea.id); openPage("detail"); };
  const openIdeaForDirectReply = (idea: Idea) => {
    setSelectedIdeaId(idea.id);
    setReplyingToId(null);
    setReply("");
    setFocusReplyOnDetailOpen(true);
    openPage("detail");
  };
  const sendInvite = (idea: Idea) => {
    const inviteSent = sentInviteIds.includes(idea.id);
    setSentInviteIds(ids => inviteSent ? ids.filter(id => id !== idea.id) : [...ids, idea.id]);
    notify(inviteSent ? "招待を取り消しました" : "招待を送信しました！");
  };
  const renderCollectionFeed = (items: Idea[], emptyMessage: string, emptyIcon: IconName) => <div className="feed-list collection-feed">{items.map(idea => <FeedCard key={idea.id} idea={{ ...idea, replies: replyCountForIdea(idea) }} onOpen={() => openIdea(idea)} onDirectReply={() => openIdeaForDirectReply(idea)} onJoin={() => sendInvite(idea)} inviteSent={sentInviteIds.includes(idea.id)} liked={likedIds.includes(idea.id)} saved={savedIds.includes(idea.id)} onLike={() => toggleLike(idea.id)} onSave={() => { const wasSaved = savedIds.includes(idea.id); toggleSave(idea.id); notify(wasSaved ? "保存を解除しました" : "保存しました"); }} showJoin={false} />)}{!items.length && <div className="empty-state"><span><Icon name={emptyIcon} size={30}/></span><b>{emptyMessage}</b></div>}</div>;

  function postIdea(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || !description.trim()) { notify("タイトルと説明を入力してください"); return; }
    const newIdea = { id: Date.now(), isOwn: true, title: title.trim(), description: description.trim(), tags: draftTags.length ? draftTags : ["アイデア"], likes: 0, replies: 0, status: "募集中", time: "たった今" };
    setIdeas(current => [newIdea, ...current]);
    setTitle(""); setDescription(""); setDraftTags([]); setUploadedImage(""); setQuery(""); setSelectedTags([]);
    setHomeTab("新着");
    openPage("home"); notify("アイデアを投稿しました");
  }

  function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = reply.trim();
    if (!message) return;
    setIdeaReplies(current => [...current, { id: String(Date.now()), ideaId: activeIdea.id, authorId: "self", parentId: replyingToId ?? undefined, name: "あなた", message, time: "たった今" }]);
    notify("返信を投稿しました"); setReply(""); setReplyingToId(null);
  }

  function startReply(item: IdeaReply) {
    setReplyingToId(item.id);
    setReply("");
    window.requestAnimationFrame(() => replyInputRef.current?.focus());
  }

  function startDirectReply() {
    setReplyingToId(null);
    setReply("");
    window.requestAnimationFrame(() => replyInputRef.current?.focus());
  }

  function handleReplyKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!replyingToId || event.key !== "Backspace") return;
    const input = event.currentTarget;
    const start = input.selectionStart ?? 0;
    const end = input.selectionEnd ?? start;
    if (start !== 0 || end !== 0) return;
    event.preventDefault();
    setReplyingToId(null);
  }

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chatInput.trim()) return;
    setMessages(current => [...current, chatInput.trim()]); setChatInput("");
  }

  const nav = <nav className="bottom-nav" aria-label="メインメニュー">
    {([ ["home", "ホーム", "home"], ["search", "検索", "search"], ["post", "投稿", "plus"], ["notifications", "通知", "bell"], ["groups", "グループ", "group"] ] as [Page, string, IconName][]).map(([target, label, icon]) =>
      <button key={target} className={`nav-item nav-item-${target} ${page === target ? "nav-active" : ""}`} onClick={() => openPage(target)} aria-label={label} aria-current={page === target ? "page" : undefined}><span className="nav-icon-wrap"><Icon name={icon} size={21} strokeWidth={page === target ? (["search", "post"].includes(target) ? 2.8 : 2.5) : 1.8} /></span><span className="nav-label">{label}</span></button>
    )}
  </nav>;

  if (page === "login") return <main className="viewport"><section className="app-shell login-shell">
    <div className="login-content">
      <div className="login-brand"><h1>Waku</h1><p className="eyebrow">ECC_IoT部内用アイデアSNS</p></div>
      <p className="login-copy">学校のメールアドレスでログインしてください</p>
      <button className="primary-button microsoft-button" disabled={authPending} onClick={signInWithMicrosoft}><span className="microsoft-mark"><i /><i /><i /><i /></span>{authPending ? "接続中…" : "Microsoftアカウントでログイン"}</button>
      {authError && <p className="auth-error" role="alert">{authError}</p>}
      <button className="text-link" onClick={() => openPage("home")}>ログインせずにデモを見る</button>
    </div>
  </section></main>;

  const bottomHidden = ["talk", "summary", "detail", "account", "myPosts", "savedPosts", "userProfile"].includes(page);
  return <main className="viewport"><section className="app-shell">
    {page === "talk" || page === "summary" ? <header className="topbar team-topbar talk-topbar">
      <button className="icon-button back-button" aria-label="戻る" onClick={() => openPage("groups")}><Icon name="back" /></button>
      <span className="team-mark">過</span>
      <div className="team-heading"><b>過去の自分と戦うゲーム</b><button ref={teamMembersToggleRef} className="team-members-toggle" aria-expanded={showTeamMembers} onClick={() => setShowTeamMembers(value => !value)}>チームメンバー 3人</button></div>
    </header> : <Header
      title={page === "home" ? "ホーム" : page === "search" ? "検索" : page === "post" ? "アイデアを投稿" : page === "notifications" ? "通知" : page === "groups" ? "グループ" : page === "account" ? "アカウント" : page === "myPosts" ? "自分の投稿" : page === "savedPosts" ? "保存した投稿" : page === "detail" ? "詳細" : page === "userProfile" ? "ユーザー" : "waku"}
      onBack={page === "detail" ? () => openPage(detailReturnPage) : page === "account" ? () => openPage(accountReturnPage) : page === "myPosts" || page === "savedPosts" ? () => openPage("account") : page === "userProfile" ? () => openPage(profileReturnPage) : undefined}
      onProfile={["home", "search", "notifications", "groups"].includes(page) ? openAccount : undefined}
      right={page === "post" ? <button className="draft-button" onClick={() => notify("下書きを保存しました")}>下書き</button> : null}
    />}
    {(page === "talk" || page === "summary") && showTeamMembers && <div ref={teamMembersPopoverRef} className="team-members-popover" aria-label="現在のチームメンバー">{[{ initial: "康", name: "康", own: true, skills: [] }, { initial: "裕", name: "裕", own: false, skills: ["バックエンド"] }, { initial: "美", name: "美奈", own: false, skills: ["フロントエンド"] }].map((member, index) => <button className="team-member" key={`${member.initial}-${index}`} onClick={() => { setShowTeamMembers(false); if (!member.own) openTeamMemberProfile(member.name, member.skills); }}><Avatar label={member.initial} size="medium"/><span>{member.name}</span></button>)}</div>}
    {page === "talk" || page === "summary" ? <Tabs items={["トーク", "まとめ"]} selected={page === "talk" ? "トーク" : "まとめ"} onSelect={value => openPage(value === "トーク" ? "talk" : "summary")} /> : null}

    <div className={`screen-scroll ${bottomHidden ? "scroll-chat" : ""} ${page === "detail" ? "scroll-detail" : ""} ${["account", "myPosts", "savedPosts"].includes(page) ? "scroll-account" : ""} ${page === "userProfile" ? "scroll-profile" : ""}`} key={page}>
      {page === "home" && <>
        <Tabs className="home-tabs" items={["おすすめ", "新着"]} selected={homeTab} onSelect={setHomeTab} />
        <div className="feed-list">{homeIdeas.map(idea => <FeedCard key={idea.id} idea={{ ...idea, replies: replyCountForIdea(idea) }} onOpen={() => openIdea(idea)} onDirectReply={() => openIdeaForDirectReply(idea)} onJoin={() => sendInvite(idea)} inviteSent={sentInviteIds.includes(idea.id)} liked={likedIds.includes(idea.id)} saved={savedIds.includes(idea.id)} onLike={() => toggleLike(idea.id)} onSave={() => { toggleSave(idea.id); notify(savedIds.includes(idea.id) ? "保存を解除しました" : "保存しました"); }} showJoin={false} />)}</div>
      </>}

      {page === "search" && <>
        <div className="search-box"><Icon name="search" size={19} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="アイデアを検索" aria-label="アイデアを検索" />{query && <button className="clear-button" onClick={() => setQuery("")} aria-label="検索をクリア"><Icon name="close" size={16} /></button>}</div>
        <div className="chips-row">{tagOptions.map(tag => <button key={tag} className={`filter-chip ${selectedTags.includes(tag) ? "chip-selected" : ""}`} onClick={() => toggle(tag, selectedTags, setSelectedTags)}>{tag}</button>)}</div>
        {hasSearchCriteria && <>
          <div className="result-row"><span>検索結果 <b>{searchResults.length}</b>件</span><button onClick={() => notify("おすすめ順で表示中")}>おすすめ順 <Icon name="chevronDown" size={14} /></button></div>
          <div className="feed-list search-results">{searchResults.map(idea => <FeedCard key={idea.id} idea={{ ...idea, replies: replyCountForIdea(idea) }} onOpen={() => openIdea(idea)} onDirectReply={() => openIdeaForDirectReply(idea)} onJoin={() => sendInvite(idea)} inviteSent={sentInviteIds.includes(idea.id)} liked={likedIds.includes(idea.id)} saved={savedIds.includes(idea.id)} onLike={() => toggleLike(idea.id)} onSave={() => toggleSave(idea.id)} showJoin={false} />)}{!searchResults.length && <div className="empty-state"><span><Icon name="search" size={32} /></span><b>アイデアが見つかりません</b><p>検索語やタグを変えてみてください。</p></div>}</div>
        </>}
      </>}

      {page === "post" && <form className="post-form" onSubmit={postIdea}>
        <label className="field-label" htmlFor="idea-title">タイトル <b>*</b></label><input id="idea-title" className="text-input" value={title} onChange={event => setTitle(event.target.value)} placeholder="アイデア名" maxLength={60} required />
        <div className="label-row"><label className="field-label" htmlFor="idea-description">説明 <b>*</b></label><span>{description.length}/500</span></div><textarea id="idea-description" className="text-input text-area" value={description} onChange={event => setDescription(event.target.value)} placeholder="アイデア概要、募集する役割等" maxLength={500} required />
        <button className="upload-panel" type="button" onClick={() => fileRef.current?.click()}><span className="upload-icon"><Icon name="upload" size={19} /></span><span><b>{uploadedImage || "画像を追加"}</b><small>複数可・任意</small></span><span className="upload-plus"><Icon name="plus" size={20} /></span></button>
        <input ref={fileRef} className="visually-hidden" type="file" accept="image/*" onChange={event => setUploadedImage(event.target.files?.[0]?.name ?? "")} />
        <label className="field-label tag-label">ジャンル・技術（任意）</label><div className="chips-row tag-picker">{tagOptions.map(tag => <button key={tag} type="button" className={`filter-chip ${draftTags.includes(tag) ? "chip-selected" : ""}`} onClick={() => toggle(tag, draftTags, setDraftTags)}>{tag}</button>)}</div>
        <button className="primary-button publish-button" type="submit">アイデアを投稿する</button>
      </form>}

      {page === "notifications" && <>
        <div className="notification-list">
          <NotificationCard title="過去の自分と戦うゲーム" message="「おもしろそう！FPSならやる」" time="10分前" onOpen={() => openPage("detail")} />
          <InviteCard project="過去の自分と戦うゲーム" isOwnIdea role="バックエンド" message="一緒に作りたい" state={responded["invite-1"]} onRespond={value => { setResponded(old => ({ ...old, "invite-1": value })); notify(value === "accepted" ? "参加リクエストを承認しました" : "リクエストを見送りました"); }} onOpen={() => openAnonymousProfile("匿名ユーザー", ["バックエンド"])} />
          <NotificationCard title="過去の自分と戦うゲーム" message="「成長度合いをグラフで見たいな」" time="1時間前" onOpen={() => openPage("detail")} />
          <InviteCard project="AIで勉強を続けるアプリ" isOwnIdea={false} message="フロントやりませんか？" state={responded["invite-2"]} onRespond={value => { setResponded(old => ({ ...old, "invite-2": value })); notify(value === "accepted" ? "参加リクエストを承認しました" : "リクエストを見送りました"); }} onOpen={() => openAnonymousProfile("匿名ユーザー", ["フロントエンド"])} />
        </div>
      </>}

      {page === "groups" && <>
        <div className="search-box group-search"><Icon name="search" size={19} /><input value={groupQuery} onChange={event => setGroupQuery(event.target.value)} placeholder="グループを検索" aria-label="グループを検索" /></div>
        {"過去の自分と戦うゲーム".includes(groupQuery) && <button className="group-row" onClick={() => openPage("talk")}><span className="team-mark">過</span><span className="group-row-copy"><b>過去の自分と戦うゲーム</b><small>裕：何で戦う？剣とか銃とか色々あるけど</small></span><time>10分前</time></button>}
      </>}

      {page === "account" && <>
        <div className="account-profile"><div className="account-avatar">匿</div><div><h2>匿名ユーザー</h2><p>{!authReady ? "ログイン状態を確認しています" : isAuthenticated ? "Microsoft アカウントでログイン中" : "アカウント情報はログイン後に表示されます"}</p></div></div>
        <div className="skill-section"><h2>得意分野</h2>{["フロントエンド", "バックエンド", "インフラ"].map(item => <label className="skill-option" key={item}><input type="radio" name="skill" value={item} checked={skill === item} onChange={() => setSkill(item)} /><span>{item}</span></label>)}</div>
        <div className="account-links"><button className="account-link" onClick={() => openPage("myPosts")}><span>自分の投稿</span><Icon name="chevronRight" size={18}/></button><button className="account-link" onClick={() => openPage("savedPosts")}><span>保存した投稿</span><Icon name="chevronRight" size={18}/></button></div>
        <button className="logout-button" disabled={!authReady || authPending} onClick={() => { if (isAuthenticated) void signOut(); else { setAuthError(""); openPage("login"); } }}>{isAuthenticated ? "ログアウト" : "ログイン"}</button>
      </>}

      {page === "myPosts" && renderCollectionFeed(ideas.filter(idea => idea.isOwn), "まだ投稿がありません", "plus")}
      {page === "savedPosts" && renderCollectionFeed(ideas.filter(idea => savedIds.includes(idea.id)), "保存した投稿はありません", "bookmark")}

      {page === "userProfile" && <div className="anonymous-profile">{activeProfileIsAnonymous ? <Avatar anonymous color={anonymousAvatarPalette[4]} size="large"/> : <Avatar label={activeProfileName.slice(0, 1)} size="large"/>}<div className="anonymous-profile-copy"><h1>{activeProfileName}</h1></div><div className="anonymous-profile-skills"><b>得意分野</b><div className="profile-skill-tags">{activeProfileSkills.map(item => <span className="tag" key={item}>{item}</span>)}</div></div></div>}

      {page === "detail" && <>
        <article className="detail-card">
          <div className="detail-author"><Avatar anonymous color={avatarColorForIdea(activeIdea.id)} size="small"/><span className="detail-author-identity"><span>{activeIdea.isOwn ? "自分" : "匿名ユーザー"}</span>{!activeIdea.isOwn && activeIdea.skill && <span className="author-role">{displaySkill(activeIdea.skill)}</span>}</span><span className="detail-time">7:28</span><span className="status-badge">募集中</span></div>
          <h1>{activeIdea.title}</h1><p className="detail-description">{activeIdea.description}</p>
          <div className="tag-row">{activeIdea.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>
          <div className="detail-stats"><button aria-label="アイデアに返信" onClick={startDirectReply}><Icon name="chat" size={16} /> {replyCountForIdea(activeIdea)}</button><button className={likedIds.includes(activeIdea.id) ? "liked" : ""} aria-label="いいね" aria-pressed={likedIds.includes(activeIdea.id)} onClick={() => toggleLike(activeIdea.id)}><Icon name="heart" size={17} filled={likedIds.includes(activeIdea.id)} /> {activeIdea.likes + (likedIds.includes(activeIdea.id) ? 1 : 0)}</button><button className={savedIds.includes(activeIdea.id) ? "saved" : ""} aria-label="保存" aria-pressed={savedIds.includes(activeIdea.id)} onClick={() => toggleSave(activeIdea.id)}><Icon name="bookmark" size={16} filled={savedIds.includes(activeIdea.id)} /> {savedIds.includes(activeIdea.id) ? "保存済み" : "保存"}</button></div>
          <button className={`primary-button detail-join ${sentInviteIds.includes(activeIdea.id) ? "invite-sent" : ""}`} aria-label={sentInviteIds.includes(activeIdea.id) ? "招待を取り消す" : "一緒に作りたい"} onClick={() => sendInvite(activeIdea)}>{sentInviteIds.includes(activeIdea.id) ? "招待取り消し" : "一緒に作りたい"}</button>
        </article>
        <div className="reply-list">
          {renderReplyTree(null)}
        </div>
      </>}

      {page === "talk" && <>
        <aside className="conversation-context"><Megaphone size={18} strokeWidth={1.9} aria-hidden="true" /><span>このトークでアイデアを詰めてください</span></aside>
        <div className="messages-list">
          <IncomingMessage name="裕" message="過去の自分と同じ動きをしてくるやつと戦うんだよね？" time="12:04" />
          <OutgoingMessage message="そうそう" time="既読 12:06" />
          <IncomingMessage name="美奈" message="何で戦う？剣とか銃とか色々あるけど" time="12:08" />
          {messages.map((message, index) => <OutgoingMessage key={`${index}-${message}`} message={message} time={index === messages.length - 1 ? "たった今" : "既読"} />)}
        </div>
      </>}

      {page === "summary" && <div className="summary-screen"><div className="summary-heading"><span className="summary-spark"><Icon name="spark" size={20} /></span><div><h2>アイデアのまとめ</h2><p>トークから自動で整理しました</p></div></div><div className="summary-card"><h3>企画の方向性</h3><p>毎日の記録をもとに、過去の自分と対戦できる成長ゲームをつくる。</p></div><div className="summary-card"><h3>話し合ったこと</h3><ul><li>過去の自分の行動を再現する対戦形式</li><li>武器やルールなどのゲーム性を検討中</li><li>成長の記録をグラフで見られるようにする</li></ul></div><div className="summary-card"><h3>次に決めること</h3><div className="todo-row"><span className="todo-box" />対戦ルールと使用する武器</div><div className="todo-row"><span className="todo-box" />最初に対応する記録項目</div></div><button className="summary-refresh" onClick={() => notify("最新のトークからまとめました")}><Icon name="refresh" size={14} />　まとめを更新</button></div>}
    </div>

    {page === "detail" && <form className="reply-composer detail-composer" onSubmit={sendReply}><Avatar anonymous color={selfAvatarColor} size="small"/><div className="reply-input-wrap">{replyTarget && <span className="reply-mention">@{replyTarget.name}</span>}<input ref={replyInputRef} value={reply} onChange={event => setReply(event.target.value)} onKeyDown={handleReplyKeyDown} placeholder="返信" aria-label="アイデアに返信" /></div><button className="round-send" type="submit" aria-label="返信を送る"><Icon name="send" size={16} /></button></form>}
    {page === "talk" && <form className="message-composer" onSubmit={sendMessage}><button type="button" className="attach-button" aria-label="添付" onClick={() => notify("画像やファイルを添付できます")}><Icon name="plus" size={20} /></button><input value={chatInput} onChange={event => setChatInput(event.target.value)} placeholder="メッセージを入力" aria-label="メッセージを入力" /><button type="submit" className="round-send" aria-label="メッセージを送る"><Icon name="send" size={16} /></button></form>}
    {!bottomHidden && nav}
    {toast && <div className="toast" role="status">{toast}</div>}
  </section></main>;
}

function NotificationCard({ title, message, time, onOpen }: { title: string; message: string; time: string; onOpen: () => void }) {
  return <button className="notification-card" onClick={onOpen}><span className="notification-type-icon"><Icon name="chat" size={22}/></span><span className="notification-copy"><b>{title}への返信</b><span>{message}</span><small>{time}</small></span><span className="unread-dot" /></button>;
}

function InviteCard({ project, isOwnIdea, role, message, state, onRespond, onOpen }: { project: string; isOwnIdea: boolean; role?: string; message: string; state?: string; onRespond: (value: string) => void; onOpen: () => void }) {
  const detail = isOwnIdea ? [message, role].filter(Boolean).join(" ・ ") : message;
  return <div className="invite-card"><div className="invite-main" role="button" tabIndex={0} onClick={onOpen}><span className="notification-type-icon"><Icon name="addUser" size={22}/></span><span><b>{isOwnIdea ? project : project + "から招待"}</b><small>{detail}</small></span></div>{state ? <div className={`responded-note ${state}`}>{state === "accepted" ? "承認しました" : "見送りました"}</div> : <div className="invite-actions"><button className="accept-button" onClick={() => onRespond("accepted")}>承認</button><button className="decline-button" onClick={() => onRespond("declined")}>拒否</button></div>}</div>;
}

function ReplyCard({ name, skill, message, time, avatarColor, nested = false, hasReplies = false, onReply }: { name: string; skill?: string; message: string; time: string; avatarColor: string; nested?: boolean; hasReplies?: boolean; onReply: () => void }) {
  const className = ["reply-card", nested && "reply-card-nested", hasReplies && "reply-card-has-replies"].filter(Boolean).join(" ");
  return <article className={className}><Avatar anonymous color={avatarColor} size="small"/><div className="reply-body"><div className="reply-author"><span className="reply-author-identity"><b>{name}</b>{skill && <span className="reply-role">{displaySkill(skill)}</span>}</span><span className="reply-time">{time}</span></div><button className="reply-message" onClick={onReply}>{message}</button><button className="reply-action" onClick={onReply}><Icon name="chat" size={nested ? 12 : 14} />返信</button></div></article>;
}

function IncomingMessage({ name, message, time }: { name: string; message: string; time: string }) {
  return <div className="incoming-message"><Avatar label={name.slice(0, 1)} size="small"/><div className="bubble-column"><span className="message-name">{name}</span><div className="chat-bubble incoming-bubble">{message}</div><time>{time}</time></div></div>;
}

function OutgoingMessage({ message, time }: { message: string; time: string }) {
  return <div className="outgoing-message"><div className="bubble-column"><div className="chat-bubble outgoing-bubble">{message}</div><time>{time}</time></div></div>;
}
