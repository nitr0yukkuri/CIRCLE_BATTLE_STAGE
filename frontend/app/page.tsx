"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type Page = "home" | "search" | "post" | "notifications" | "groups" | "account" | "detail" | "talk" | "summary" | "userProfile" | "login";
type Idea = { id: number; title: string; description: string; tags: string[]; likes: number; replies: number; status: string; time: string };
type IdeaReply = { name: string; message: string; time: string };

const startingIdeas: Idea[] = [
  { id: 1, title: "過去の自分と戦うゲーム", description: "昔の自分と対戦しながら成長できるゲームを作りたい。毎日の記録から、昨日の自分を少しずつ超えていくゲームです。", tags: ["ゲーム", "Unity"], likes: 24, replies: 3, status: "募集中", time: "8時間前" },
  { id: 2, title: "AIで勉強を続けるアプリ", description: "今日の予定に合わせて、無理のない学習計画を提案してくれるアプリ。", tags: ["AI", "Web"], likes: 18, replies: 3, status: "募集中", time: "5時間前" },
  { id: 3, title: "学校の空き時間マップ", description: "教室や自習スペースの混み具合を共有して、すきま時間をもっと便利に。", tags: ["IoT", "Web"], likes: 12, replies: 2, status: "募集中", time: "昨日" }
];

const tagOptions = ["IoT", "ゲーム", "Web", "AI", "Unity", "デザイン"];

function Icon({ name, size = 22, filled = false }: { name: string; size?: number; filled?: boolean }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: filled ? "currentColor" : "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  const paths: Record<string, React.ReactNode> = {
    home: <><path d="m3.5 10 8.5-7 8.5 7"/><path d="M5.5 9v11h13V9"/><path d="M9.5 20v-6h5v6"/></>,
    search: <><circle cx="10.8" cy="10.8" r="7.3"/><path d="m16.2 16.2 5 5"/></>,
    plus: <><path d="M12 4v16M4 12h16"/></>,
    group: <><circle cx="9" cy="8" r="3"/><path d="M3.5 20v-1.5A5.5 5.5 0 0 1 9 13h1"/><circle cx="17" cy="9" r="2.5"/><path d="M15 14a5 5 0 0 1 5.5 5v1"/></>,
    user: <><circle cx="12" cy="8" r="4"/><path d="M4 21v-1.5a8 8 0 0 1 16 0V21"/></>,
    bell: <><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></>,
    reply: <><path d="M20 11.5a7.5 7.5 0 0 1-8 7.5 8.6 8.6 0 0 1-3.5-.8L4 20l1.2-3.8A7.1 7.1 0 0 1 4 12c0-4.1 3.6-7.5 8-7.5s8 3.1 8 7Z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/></>,
    addUser: <><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20v-1.5A6.5 6.5 0 0 1 9 12h1"/><path d="M18 8v6M15 11h6"/></>,
    back: <><path d="m15 18-6-6 6-6"/><path d="M9 12h12"/></>,
    send: <><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></>,
    chat: <><path d="M20 11.5a7.5 7.5 0 0 1-8 7.5 8.6 8.6 0 0 1-3.5-.8L4 20l1.2-3.8A7.1 7.1 0 0 1 4 12c0-4.1 3.6-7.5 8-7.5s8 3.1 8 7Z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/></>,
    bookmark: <><path d="M6 4h12v17l-6-4-6 4z"/></>,
    heart: <path d="M20.5 8.5c0 4.5-8.5 10-8.5 10s-8.5-5.5-8.5-10a4.4 4.4 0 0 1 8.5-1.6 4.4 4.4 0 0 1 8.5 1.6Z"/>,
    upload: <><path d="M12 16V4"/><path d="m7 9 5-5 5 5"/><path d="M5 14v5h14v-5"/></>,
    spark: <><path d="m12 2 1.6 6.4L20 10l-6.4 1.6L12 18l-1.6-6.4L4 10l6.4-1.6L12 2Z"/><path d="m19 16 .7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z"/></>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
    dots: <><circle cx="5" cy="12" r="1" fill="currentColor"/><circle cx="12" cy="12" r="1" fill="currentColor"/><circle cx="19" cy="12" r="1" fill="currentColor"/></>
  };
  return <svg {...common}>{paths[name] ?? paths.spark}</svg>;
}

function Header({ title = "waku", onBack, onProfile, right }: { title?: string; onBack?: () => void; onProfile?: () => void; right?: React.ReactNode }) {
  return <header className="topbar">
    {onBack ? <button className="icon-button back-button" aria-label="戻る" onClick={onBack}><Icon name="back" /></button> : null}
    <div className="brand-title">{title}</div>
    <div className="topbar-actions">{right}{onProfile ? <button className="profile-button" aria-label="アカウント" onClick={onProfile}>康</button> : null}</div>
  </header>;
}

function Tabs({ items, selected, onSelect, className = "" }: { items: string[]; selected: string; onSelect: (value: string) => void; className?: string }) {
  return <div className={`tabs ${className}`.trim()} role="tablist">{items.map(item => <button key={item} role="tab" aria-selected={selected === item} className={`tab ${selected === item ? "is-selected" : ""}`} onClick={() => onSelect(item)}>{item}</button>)}</div>;
}

function Avatar({ label = "", image = false, size = "medium" }: { label?: string; image?: boolean; size?: "small" | "medium" | "large" }) {
  return <span className={`avatar avatar-${size}`}>{image ? <img src="/assets/787e321e6fc6f684.png" alt="" /> : label || <span className="avatar-dot" />}</span>;
}

function FeedCard({ idea, onOpen, onJoin, liked, saved, inviteSent, onLike, onSave, showJoin = true }: { idea: Idea; onOpen: () => void; onJoin: () => void; liked: boolean; saved: boolean; inviteSent: boolean; onLike: () => void; onSave: () => void; showJoin?: boolean }) {
  return <article className="idea-card" tabIndex={0} aria-label={`${idea.title} の詳細を開く`} onClick={onOpen} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); onOpen(); } }}>
    <div className="idea-meta"><Avatar image size="small" /><span className="anonymous-name">匿名ユーザー</span><span className="idea-time">{idea.time}</span><span className="status-badge">• {idea.status}</span></div>
    <button className="card-title-button" onClick={event => { event.stopPropagation(); onOpen(); }}><h2>{idea.title}</h2></button>
    <p className="idea-description">{idea.description}</p>
    <div className="tag-row">{idea.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>
    <div className="idea-actions">
      <button className="metric-button" onClick={event => { event.stopPropagation(); onOpen(); }} aria-label="返信を読む"><Icon name="chat" size={15} />{idea.replies}</button>
      <button className={`metric-button ${liked ? "liked" : ""}`} onClick={event => { event.stopPropagation(); onLike(); }} aria-label="いいね" aria-pressed={liked}><Icon name="heart" size={17} filled={liked} />{idea.likes + (liked ? 1 : 0)}</button>
      <button className={`metric-button ${saved ? "saved" : ""}`} onClick={event => { event.stopPropagation(); onSave(); }} aria-label="保存" aria-pressed={saved}><Icon name="bookmark" size={16} filled={saved} />{saved ? "保存済み" : "保存"}</button>
    </div>
    {showJoin && <button className={`primary-button card-join ${inviteSent ? "invite-sent" : ""}`} disabled={inviteSent} onClick={event => { event.stopPropagation(); onJoin(); }}>{inviteSent ? "招待を送信しました" : "一緒に作りたい"}</button>}
  </article>;
}

export default function App() {
  const [page, setPage] = useState<Page>("home");
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authPending, setAuthPending] = useState(false);
  const [authError, setAuthError] = useState("");
  const [schoolEmail, setSchoolEmail] = useState("");
  const [ideas, setIdeas] = useState(startingIdeas);
  const [selectedIdeaId, setSelectedIdeaId] = useState(startingIdeas[0].id);
  const [ideaReplies, setIdeaReplies] = useState<IdeaReply[]>([
    { name: "匿名ユーザー", message: "成長度合いをグラフで見たいな", time: "12:04" },
    { name: "匿名ユーザー", message: "それいいね。記録を見返せると続きそう！", time: "12:06" },
    { name: "匿名ユーザー", message: "おもしろそう！FPSならやる", time: "12:08" }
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
  const [messages, setMessages] = useState(["そうそう。毎日少しずつ成長するイメージ！"]);
  const [chatInput, setChatInput] = useState("");
  const [responded, setResponded] = useState<Record<string, string>>({});
  const [sentInviteIds, setSentInviteIds] = useState<number[]>([]);
  const [showTeamMembers, setShowTeamMembers] = useState(false);
  const [activeProfileName, setActiveProfileName] = useState("匿名ユーザー");
  const [profileReturnPage, setProfileReturnPage] = useState<Page>("notifications");
  const [uploadedImage, setUploadedImage] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const activeIdea = ideas.find(idea => idea.id === selectedIdeaId) ?? ideas[0];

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
    if (result === "domain-error") { setAuthError("@ecc.ac.jp のメールアドレスでログインしてください。"); setPage("login"); }
    if (result === "success") setPage("account");
    if (result) { url.searchParams.delete("auth"); window.history.replaceState(null, "", url.pathname + url.search + url.hash); }
  }, []);

  async function signInWithMicrosoft() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setAuthError("ログインの準備ができていません。時間をおいてお試しください。"); return; }
    setAuthError(""); setAuthPending(true);
    try {
      const email = schoolEmail.trim();
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "azure",
        options: {
          scopes: "email",
          redirectTo: `${window.location.origin}/auth/callback`,
          ...(email ? { queryParams: { login_hint: email } } : {}),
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
  const openPage = (next: Page) => { setPage(next); setToast(""); };
  const openAnonymousProfile = (name = "匿名ユーザー") => { setActiveProfileName(name); setProfileReturnPage(page); openPage("userProfile"); };
  const visibleIdeas = useMemo(() => {
    const source = page === "search" ? ideas : [...ideas].sort((a, b) => homeTab === "新着" ? b.id - a.id : b.likes - a.likes).slice(0, 3);
    const searched = source.filter(idea => `${idea.title} ${idea.description} ${idea.tags.join(" ")}`.toLowerCase().includes(query.toLowerCase()));
    return selectedTags.length ? searched.filter(idea => selectedTags.some(tag => idea.tags.includes(tag))) : searched;
  }, [ideas, homeTab, page, query, selectedTags]);
  const toggle = (value: string, values: string[], setValues: (next: string[]) => void) => setValues(values.includes(value) ? values.filter(item => item !== value) : [...values, value]);
  const toggleLike = (id: number) => setLikedIds(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]);
  const toggleSave = (id: number) => setSavedIds(ids => ids.includes(id) ? ids.filter(item => item !== id) : [...ids, id]);
  const openIdea = (idea: Idea) => { setSelectedIdeaId(idea.id); openPage("detail"); };
  const sendInvite = (idea: Idea) => {
    if (sentInviteIds.includes(idea.id)) return;
    setSentInviteIds(ids => [...ids, idea.id]);
    notify("招待を送信しました！");
  };

  function postIdea(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || !description.trim()) { notify("タイトルと説明を入力してください"); return; }
    const newIdea = { id: Date.now(), title: title.trim(), description: description.trim(), tags: draftTags.length ? draftTags : ["アイデア"], likes: 0, replies: 0, status: "募集中", time: "たった今" };
    setIdeas(current => [newIdea, ...current]);
    setTitle(""); setDescription(""); setDraftTags([]); setUploadedImage(""); setQuery(""); setSelectedTags([]);
    setHomeTab("新着");
    openPage("home"); notify("アイデアを投稿しました");
  }

  function sendReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reply.trim()) return;
    setIdeaReplies(current => [...current, { name: "あなた", message: reply.trim(), time: "たった今" }]);
    setIdeas(current => current.map(idea => idea.id === activeIdea?.id ? { ...idea, replies: idea.replies + 1 } : idea));
    notify("返信を投稿しました"); setReply("");
  }

  function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chatInput.trim()) return;
    setMessages(current => [...current, chatInput.trim()]); setChatInput("");
  }

  const nav = <nav className="bottom-nav" aria-label="メインメニュー">
    {([ ["home", "ホーム", "home"], ["search", "検索", "search"], ["post", "投稿", "plus"], ["notifications", "通知", "bell"], ["groups", "グループ", "group"] ] as [Page, string, string][]).map(([target, label, icon]) =>
      <button key={target} className={`nav-item ${page === target ? "nav-active" : ""}`} onClick={() => openPage(target)} aria-label={label} aria-current={page === target ? "page" : undefined}><Icon name={icon} size={21} /><span className="nav-label">{label}</span></button>
    )}
  </nav>;

  if (page === "login") return <main className="viewport"><section className="app-shell login-shell">
    <Header title="waku" onBack={() => openPage("home")} />
    <div className="login-content">
      <div className="bubble-mark" aria-label="5つの泡"><i /><i /><i /><i /><i /></div>
      <p className="eyebrow">ECC_IoT部内用アイデアSNS</p>
      <h1>アイデアを、<br />一緒につくろう。</h1>
      <p className="login-copy">学校のメールアドレスでログインしてください</p>
      <label className="field-label" htmlFor="school-email">学校のメールアドレス</label>
      <input id="school-email" className="text-input" type="email" placeholder="name@ecc.ac.jp" value={schoolEmail} onChange={event => setSchoolEmail(event.target.value)} />
      <button className="primary-button microsoft-button" disabled={authPending} onClick={signInWithMicrosoft}><span className="microsoft-mark"><i /><i /><i /><i /></span>{authPending ? "接続中…" : "Microsoftアカウントでログイン"}</button>
      {authError && <p className="auth-error" role="alert">{authError}</p>}
      <button className="text-link" onClick={() => openPage("home")}>ログインせずにデモを見る</button>
    </div>
  </section></main>;

  const bottomHidden = ["talk", "summary", "detail", "account", "userProfile"].includes(page);
  return <main className="viewport"><section className="app-shell">
    {page === "talk" || page === "summary" ? <header className="topbar team-topbar">
      <button className="icon-button back-button" aria-label="戻る" onClick={() => openPage("groups")}><Icon name="back" /></button>
      <span className="team-mark">過</span>
      <div className="team-heading"><b>過去の自分と戦うゲーム</b><button className="team-members-toggle" aria-expanded={showTeamMembers} onClick={() => setShowTeamMembers(value => !value)}>チームメンバー 3人</button></div>
    </header> : <Header
      title={page === "home" ? "ホーム" : page === "search" ? "検索" : page === "post" ? "アイデアを投稿" : page === "notifications" ? "通知" : page === "groups" ? "グループ" : page === "account" ? "アカウント" : page === "detail" ? "詳細" : page === "userProfile" ? "ユーザー" : "waku"}
      onBack={page === "detail" || page === "account" ? () => openPage("home") : page === "userProfile" ? () => openPage(profileReturnPage) : undefined}
      onProfile={["home", "search", "notifications", "groups"].includes(page) ? () => openPage("account") : undefined}
      right={page === "post" ? <button className="draft-button" onClick={() => notify("下書きを保存しました")}>下書き</button> : null}
    />}
    {(page === "talk" || page === "summary") && showTeamMembers && <div className="team-members-popover" aria-label="現在のチームメンバー">{[{ initial: "康", name: "あなた", own: true }, { initial: "裕", name: "匿名ユーザー" }, { initial: "美", name: "匿名ユーザー" }].map((member, index) => <button className="team-member" key={`${member.initial}-${index}`} onClick={() => { setShowTeamMembers(false); if (!member.own) openAnonymousProfile(member.name); }}><Avatar label={member.initial} size="medium"/><span>{member.name}</span></button>)}</div>}
    {page === "talk" || page === "summary" ? <Tabs items={["トーク", "まとめ"]} selected={page === "talk" ? "トーク" : "まとめ"} onSelect={value => openPage(value === "トーク" ? "talk" : "summary")} /> : null}

    <div className={`screen-scroll ${bottomHidden ? "scroll-chat" : ""} ${page === "detail" ? "scroll-detail" : ""} ${page === "account" ? "scroll-account" : ""} ${page === "userProfile" ? "scroll-profile" : ""}`} key={page}>
      {page === "home" && <>
        <Tabs className="home-tabs" items={["おすすめ", "新着"]} selected={homeTab} onSelect={setHomeTab} />
        <div className="feed-list">{visibleIdeas.map(idea => <FeedCard key={idea.id} idea={idea} onOpen={() => openIdea(idea)} onJoin={() => sendInvite(idea)} inviteSent={sentInviteIds.includes(idea.id)} liked={likedIds.includes(idea.id)} saved={savedIds.includes(idea.id)} onLike={() => toggleLike(idea.id)} onSave={() => { toggleSave(idea.id); notify(savedIds.includes(idea.id) ? "保存を解除しました" : "保存しました"); }} showJoin={false} />)}</div>
        <button className="quiet-link" onClick={() => openPage("search")}>アイデアをもっと見る <span>→</span></button>
      </>}

      {page === "search" && <>
        <div className="search-box"><Icon name="search" size={19} /><input value={query} onChange={event => setQuery(event.target.value)} placeholder="アイデアを検索" aria-label="アイデアを検索" />{query && <button className="clear-button" onClick={() => setQuery("")} aria-label="検索をクリア"><Icon name="close" size={16} /></button>}</div>
        <div className="chips-row">{["募集中", "IoT", "ゲーム", "Web"].map((tag, i) => { const selected = i === 0 ? false : selectedTags.includes(tag); return <button key={tag} className={`filter-chip ${selected ? "chip-selected" : ""}`} onClick={() => i === 0 ? notify("募集中のアイデアを表示中") : toggle(tag, selectedTags, setSelectedTags)}>{tag}</button>; })}</div>
        <div className="result-row"><span>検索結果 <b>{visibleIdeas.length}</b>件</span><button onClick={() => notify("おすすめ順で表示中")}>おすすめ順 <span>⌄</span></button></div>
        <div className="feed-list search-results">{visibleIdeas.map(idea => <FeedCard key={idea.id} idea={idea} onOpen={() => openIdea(idea)} onJoin={() => sendInvite(idea)} inviteSent={sentInviteIds.includes(idea.id)} liked={likedIds.includes(idea.id)} saved={savedIds.includes(idea.id)} onLike={() => toggleLike(idea.id)} onSave={() => toggleSave(idea.id)} />)}{!visibleIdeas.length && <div className="empty-state"><span>⌕</span><b>アイデアが見つかりません</b><p>検索語やタグを変えてみてください。</p></div>}</div>
      </>}

      {page === "post" && <form className="post-form" onSubmit={postIdea}>
        <label className="field-label" htmlFor="idea-title">タイトル <b>*</b></label><input id="idea-title" className="text-input" value={title} onChange={event => setTitle(event.target.value)} placeholder="アイデア名" maxLength={60} required />
        <div className="label-row"><label className="field-label" htmlFor="idea-description">説明 <b>*</b></label><span>{description.length}/500</span></div><textarea id="idea-description" className="text-input text-area" value={description} onChange={event => setDescription(event.target.value)} placeholder="アイデア概要、募集する役割等" maxLength={500} required />
        <button className="upload-panel" type="button" onClick={() => fileRef.current?.click()}><span className="upload-icon"><Icon name="upload" size={19} /></span><span><b>{uploadedImage || "画像を追加"}</b><small>複数可・任意</small></span><span className="upload-plus">＋</span></button>
        <input ref={fileRef} className="visually-hidden" type="file" accept="image/*" onChange={event => setUploadedImage(event.target.files?.[0]?.name ?? "")} />
        <label className="field-label tag-label">ジャンル・技術（任意）</label><div className="chips-row tag-picker">{tagOptions.map(tag => <button key={tag} type="button" className={`filter-chip ${draftTags.includes(tag) ? "chip-selected" : ""}`} onClick={() => toggle(tag, draftTags, setDraftTags)}>{tag}</button>)}</div>
        <div className="form-note"><Icon name="spark" size={16} /><span>あとから内容を編集できます</span></div>
        <button className="primary-button publish-button" type="submit">アイデアを投稿する</button>
      </form>}

      {page === "notifications" && <>
        <div className="notification-list">
          <NotificationCard avatar="裕" title="過去の自分と戦うゲーム" message="「FPSならやる」と返信がありました" time="10分前" onOpen={() => openPage("detail")} />
          <InviteCard name="匿名ユーザー" project="過去の自分と戦うゲーム" message="一緒に作りたい" state={responded["invite-1"]} onRespond={value => { setResponded(old => ({ ...old, "invite-1": value })); notify(value === "accepted" ? "参加リクエストを承認しました" : "リクエストを見送りました"); }} onOpen={() => openAnonymousProfile()} />
          <NotificationCard avatar="美" title="過去の自分と戦うゲーム" message="「おもしろそう！」と返信がありました" time="1時間前" onOpen={() => openPage("detail")} />
          <InviteCard name="匿名ユーザー" project="AIで勉強を続けるアプリ" message="フロントやりませんか？" state={responded["invite-2"]} onRespond={value => { setResponded(old => ({ ...old, "invite-2": value })); notify(value === "accepted" ? "参加リクエストを承認しました" : "リクエストを見送りました"); }} onOpen={() => openAnonymousProfile()} />
          <NotificationCard avatar="AI" title="AIで勉強を続けるアプリ" message="フロントやりませんか？" time="昨日" onOpen={() => openPage("notifications")} />
        </div>
      </>}

      {page === "groups" && <>
        <div className="search-box group-search"><Icon name="search" size={19} /><input value={groupQuery} onChange={event => setGroupQuery(event.target.value)} placeholder="グループを検索" aria-label="グループを検索" /></div>
        {"過去の自分と戦うゲーム".includes(groupQuery) && <button className="group-row" onClick={() => openPage("talk")}><span className="team-mark">過</span><span className="group-row-copy"><b>過去の自分と戦うゲーム</b><small>裕：何で戦う？剣とか銃とか色々あるけど</small></span><time>10分前</time></button>}
      </>}

      {page === "account" && <>
        <div className="account-profile"><div className="account-avatar">匿</div><div><h2>匿名ユーザー</h2><p>{!authReady ? "ログイン状態を確認しています" : isAuthenticated ? "Microsoft アカウントでログイン中" : "アカウント情報はログイン後に表示されます"}</p></div></div>
        <div className="skill-section"><h2>得意分野</h2>{["フロントエンド", "バックエンド", "インフラ"].map(item => <label className="skill-option" key={item}><input type="radio" name="skill" value={item} checked={skill === item} onChange={() => setSkill(item)} /><span>{item}</span></label>)}</div>
        <button className="logout-button" disabled={!authReady || authPending} onClick={() => { if (isAuthenticated) void signOut(); else { setAuthError(""); openPage("login"); } }}>{isAuthenticated ? "ログアウト" : "ログイン"}</button>
      </>}

      {page === "userProfile" && <div className="anonymous-profile"><Avatar label={activeProfileName === "あなた" ? "康" : "匿"} size="large"/><div className="anonymous-profile-copy"><span className="anonymous-label">匿名プロフィール</span><h1>{activeProfileName}</h1><p>参加しているアイデアやプロフィール情報は匿名で表示されています。</p></div><div className="anonymous-profile-section"><b>参加しているチーム</b><span>過去の自分と戦うゲーム</span></div></div>}

      {page === "detail" && <>
        <article className="detail-card">
          <div className="detail-author"><Avatar image size="small"/><span>匿名ユーザー</span><span className="detail-time">7:28</span><span className="status-badge">• 募集中</span></div>
          <h1>{activeIdea.title}</h1><p className="detail-description">{activeIdea.description}</p>
          <div className="tag-row">{activeIdea.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>
          <div className="detail-stats"><span><Icon name="chat" size={16} /> {ideaReplies.length}</span><button className={likedIds.includes(activeIdea.id) ? "liked" : ""} aria-label="いいね" aria-pressed={likedIds.includes(activeIdea.id)} onClick={() => toggleLike(activeIdea.id)}><Icon name="heart" size={17} filled={likedIds.includes(activeIdea.id)} /> {activeIdea.likes + (likedIds.includes(activeIdea.id) ? 1 : 0)}</button><button className={savedIds.includes(activeIdea.id) ? "saved" : ""} aria-label="保存" aria-pressed={savedIds.includes(activeIdea.id)} onClick={() => toggleSave(activeIdea.id)}><Icon name="bookmark" size={16} filled={savedIds.includes(activeIdea.id)} /> {savedIds.includes(activeIdea.id) ? "保存済み" : "保存"}</button></div>
          <button className={`primary-button detail-join ${sentInviteIds.includes(activeIdea.id) ? "invite-sent" : ""}`} disabled={sentInviteIds.includes(activeIdea.id)} onClick={() => sendInvite(activeIdea)}>{sentInviteIds.includes(activeIdea.id) ? "招待を送信しました" : "一緒に作りたい"}</button>
        </article>
        <div className="reply-heading"><h2>アイデアへの返信</h2><span>{ideaReplies.length}件</span></div>
        <div className="reply-list">
          {ideaReplies.map((item, index) => <ReplyCard key={`${item.time}-${index}`} name={item.name} message={item.message} time={item.time} onReply={() => setReply(`@${item.name} `)} />)}
        </div>
      </>}

      {page === "talk" && <>
        <div className="conversation-context"><Icon name="spark" size={15} />このトークでアイデアを詰めてください</div>
        <div className="messages-list">
          <IncomingMessage name="裕" message="過去の自分と同じ動きをしてくるやつと戦うんだよね？" time="12:04" />
          <OutgoingMessage message="そうそう" time="既読 12:06" />
          <IncomingMessage name="美奈" message="何で戦う？剣とか銃とか色々あるけど" time="12:08" />
          {messages.map((message, index) => <OutgoingMessage key={`${index}-${message}`} message={message} time={index === messages.length - 1 ? "たった今" : "既読"} />)}
        </div>
      </>}

      {page === "summary" && <div className="summary-screen"><div className="summary-heading"><span className="summary-spark"><Icon name="spark" size={20} /></span><div><h2>アイデアのまとめ</h2><p>トークから自動で整理しました</p></div></div><div className="summary-card"><h3>企画の方向性</h3><p>毎日の記録をもとに、過去の自分と対戦できる成長ゲームをつくる。</p></div><div className="summary-card"><h3>話し合ったこと</h3><ul><li>過去の自分の行動を再現する対戦形式</li><li>武器やルールなどのゲーム性を検討中</li><li>成長の記録をグラフで見られるようにする</li></ul></div><div className="summary-card"><h3>次に決めること</h3><div className="todo-row"><span className="todo-box" />対戦ルールと使用する武器</div><div className="todo-row"><span className="todo-box" />最初に対応する記録項目</div></div><button className="summary-refresh" onClick={() => notify("最新のトークからまとめました")}>↻　まとめを更新</button></div>}
    </div>

    {page === "detail" && <form className="reply-composer detail-composer" onSubmit={sendReply}><Avatar image size="small"/><input value={reply} onChange={event => setReply(event.target.value)} placeholder="返信" aria-label="アイデアに返信" /><button className="round-send" type="submit" aria-label="返信を送る"><Icon name="send" size={16} /></button></form>}
    {page === "talk" && <form className="message-composer" onSubmit={sendMessage}><button type="button" className="attach-button" aria-label="添付" onClick={() => notify("画像やファイルを添付できます")}><Icon name="plus" size={20} /></button><input value={chatInput} onChange={event => setChatInput(event.target.value)} placeholder="メッセージを入力" aria-label="メッセージを入力" /><button type="submit" className="round-send" aria-label="メッセージを送る"><Icon name="send" size={16} /></button></form>}
    {!bottomHidden && nav}
    {toast && <div className="toast" role="status">{toast}</div>}
  </section></main>;
}

function NotificationCard({ avatar, title, message, time, onOpen }: { avatar: string; title: string; message: string; time: string; onOpen: () => void }) {
  return <button className="notification-card" onClick={onOpen}><span className="notification-type-icon"><Icon name="reply" size={18}/></span><span className="notification-copy"><b>{avatar}さんから返信</b><span>{message}</span><small>{title} ・ {time}</small></span><span className="unread-dot" /></button>;
}

function InviteCard({ name, project, message, state, onRespond, onOpen }: { name: string; project: string; message: string; state?: string; onRespond: (value: string) => void; onOpen: () => void }) {
  return <div className="invite-card"><div className="invite-main" role="button" tabIndex={0} onClick={onOpen}><span className="notification-type-icon"><Icon name="addUser" size={18}/></span><span><b>{name}</b><small>{project} から招待</small><em>「{message}」</em></span></div>{state ? <div className={`responded-note ${state}`}>{state === "accepted" ? "承認しました" : "見送りました"}</div> : <div className="invite-actions"><button className="accept-button" onClick={() => onRespond("accepted")}>承認</button><button className="decline-button" onClick={() => onRespond("declined")}>拒否</button></div>}</div>;
}

function ReplyCard({ name, message, time, onReply }: { name: string; message: string; time: string; onReply: () => void }) {
  return <article className="reply-card"><Avatar image size="small"/><div className="reply-body"><div className="reply-author"><b>{name}</b><span> • {time}</span></div><button className="reply-message" onClick={onReply}>{message}</button><button className="reply-action" onClick={onReply}><Icon name="reply" size={14} />返信</button></div></article>;
}

function MenuRow({ icon, title, detail, onClick }: { icon: string; title: string; detail: string; onClick: () => void }) {
  return <button className="menu-row" onClick={onClick}><span className="menu-icon"><Icon name={icon} size={18} /></span><span><b>{title}</b><small>{detail}</small></span><span className="chevron">›</span></button>;
}

function IncomingMessage({ name, message, time }: { name: string; message: string; time: string }) {
  return <div className="incoming-message"><Avatar label={name.slice(0, 1)} size="small"/><div className="bubble-column"><span className="message-name">{name}</span><div className="chat-bubble incoming-bubble">{message}</div><time>{time}</time></div></div>;
}

function OutgoingMessage({ message, time }: { message: string; time: string }) {
  return <div className="outgoing-message"><div className="bubble-column"><div className="chat-bubble outgoing-bubble">{message}</div><time>{time}</time></div></div>;
}
