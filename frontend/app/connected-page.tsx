"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Bell, Bookmark, Check, ChevronRight, Heart, Home, Megaphone, MessageCircle, Plus, Reply, Search, Send, Sparkles, Upload, UserRound, UserRoundPlus, UsersRound, X } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, sparkApi } from "@/lib/api";
import type { Idea, Proposal, ProposalReply, TeamDecision, TeamDetail } from "@/lib/contracts";
import { bookmarksQuery, ideaDetailQuery, ideaFeedQuery, ideaSearchQuery, myIdeasQuery, proposalRepliesQuery, proposalsQuery as proposalsByIdeaQuery } from "@/lib/queries/ideas";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";

type AppPage = "home" | "search" | "post" | "notifications" | "groups" | "account" | "detail" | "talk" | "userProfile" | "myIdeas" | "saved" | "applications" | "login";
type TeamSection = "idea" | "talk" | "decisions";
const tagOptions = ["IoT", "ゲーム", "Web", "AI", "Unity", "デザイン"];

const anonymousAvatarPalette = ["#4F46E5", "#0F766E", "#BE185D", "#B45309", "#7C3AED", "#047857", "#0369A1", "#A21CAF"];
const iconComponents = {
  home: Home, search: Search, plus: Plus, group: UsersRound, bell: Bell, reply: Reply, addUser: UserRoundPlus, back: ArrowLeft,
  send: Send, chat: MessageCircle, bookmark: Bookmark, heart: Heart, upload: Upload, spark: Sparkles, close: X, check: Check,
  chevronRight: ChevronRight, megaphone: Megaphone,
} as const;
type IconName = keyof typeof iconComponents;

function avatarColorFor(name: string) {
  const sum = [...name].reduce((total, char) => total + char.charCodeAt(0), 0);
  return anonymousAvatarPalette[sum % anonymousAvatarPalette.length];
}

function Icon({ name, size = 22, filled = false, strokeWidth = 1.8 }: { name: string; size?: number; filled?: boolean; strokeWidth?: number }) {
  const LucideIcon = iconComponents[name as IconName] ?? Sparkles;
  return <LucideIcon size={size} strokeWidth={strokeWidth} fill={filled ? "currentColor" : "none"} aria-hidden="true" />;
}

function Header({ title = "waku", onBack, onProfile, right }: { title?: string; onBack?: () => void; onProfile?: () => void; right?: React.ReactNode }) {
  return <header className="topbar">{onBack && <button className="icon-button back-button" aria-label="戻る" onClick={onBack}><Icon name="back" /></button>}<div className="brand-title">{title}</div><div className="topbar-actions">{right}{onProfile && <button className="profile-button" aria-label="アカウント" onClick={onProfile}>匿</button>}</div></header>;
}

function Tabs({ items, selected, onSelect, className = "" }: { items: string[]; selected: string; onSelect: (value: string) => void; className?: string }) {
  return <div className={`tabs ${className}`.trim()} role="tablist">{items.map(item => <button key={item} role="tab" aria-selected={selected === item} className={`tab ${selected === item ? "is-selected" : ""}`} onClick={() => onSelect(item)}>{item}</button>)}</div>;
}

function Avatar({ name = "匿名ユーザー", size = "medium" }: { name?: string; size?: "small" | "medium" | "large" }) {
  return <span className={`avatar avatar-${size}`} style={{ backgroundColor: avatarColorFor(name), color: "#fff" }}><UserRound className="avatar-person" aria-hidden="true" strokeWidth={2.1}/></span>;
}

function IdeaImageGallery({ idea }: { idea: Pick<Idea, "id" | "title" | "image_positions"> }) {
  const imageUrls = useQuery({
    queryKey: ["ideas", idea.id, "signed-images"],
    queryFn: async () => {
      const urls = await Promise.all(idea.image_positions.map((position) => sparkApi.ideaImageUrl(idea.id, position).catch(() => null)));
      return urls.filter((image): image is NonNullable<typeof image> => Boolean(image));
    },
    enabled: idea.image_positions.length > 0,
    staleTime: 50 * 60 * 1000,
    refetchInterval: 50 * 60 * 1000,
  });
  if (!imageUrls.data?.length) return null;
  return <div className="idea-image-gallery">{imageUrls.data.map((image, index) => <img key={`${idea.id}-${index}`} src={image.signed_url} alt={`${idea.title} の画像 ${index + 1}`} loading="lazy"/>)}</div>;
}

function relativeTime(value: string): string {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  if (minutes < 1) return "たった今";
  if (minutes < 60) return `${minutes}分前`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}時間前`;
  return `${Math.floor(hours / 24)}日前`;
}

function FeedCard({ idea, onOpen, onLike, onSave, onJoin, applicationStatus, currentUserId, showJoin = false }: {
  idea: Idea; onOpen: () => void; onLike: () => void; onSave: () => void; onJoin: () => void;
  applicationStatus?: string; currentUserId?: string; showJoin?: boolean;
}) {
  const own = currentUserId === idea.author_public_id;
  const statusLabel = idea.status === "recruiting" ? "募集中" : idea.status === "draft" ? "下書き" : idea.status === "archived" ? "アーカイブ" : "募集終了";
  const joinLabel = applicationStatus === "pending" ? "参加申請中" : applicationStatus === "approved" ? "参加済み" : "一緒に作りたい";
  return <article className="idea-card" tabIndex={0} aria-label={`${idea.title} の詳細を開く`} onClick={onOpen} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); onOpen(); } }}>
    <div className="idea-meta"><Avatar name={idea.author_name} size="small"/><span className="anonymous-name author-identity"><span>{own ? "自分" : idea.author_name}</span></span><span className="idea-time">{relativeTime(idea.created_at)}</span><span className={`status-badge ${idea.status !== "recruiting" ? "status-closed" : ""}`}>{statusLabel}</span></div>
    <button className="card-title-button" onClick={event => { event.stopPropagation(); onOpen(); }}><h2>{idea.title}</h2></button>
    <p className="idea-description">{idea.description}</p>
    <IdeaImageGallery idea={idea}/>
    <div className="tag-row">{idea.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>
    <div className="idea-actions">
      <button className="metric-button" onClick={event => { event.stopPropagation(); onOpen(); }} aria-label="提案を読む"><Icon name="chat" size={15}/>{idea.proposals}</button>
      <button className={`metric-button ${idea.is_liked ? "liked" : ""}`} onClick={event => { event.stopPropagation(); onLike(); }} aria-label="いいね" aria-pressed={idea.is_liked}><Icon name="heart" size={17} filled={idea.is_liked}/>{idea.likes}</button>
      <button className={`metric-button ${idea.is_bookmarked ? "saved" : ""}`} onClick={event => { event.stopPropagation(); onSave(); }} aria-label="保存" aria-pressed={idea.is_bookmarked}><Icon name="bookmark" size={16} filled={idea.is_bookmarked}/>{idea.is_bookmarked ? "保存済み" : "保存"}</button>
    </div>
    {showJoin && !own && idea.status === "recruiting" && <button className={`primary-button card-join ${applicationStatus ? "invite-sent" : ""}`} disabled={Boolean(applicationStatus)} onClick={event => { event.stopPropagation(); onJoin(); }}>{joinLabel}</button>}
  </article>;
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="empty-state"><span><Icon name="search" size={32}/></span><b>{title}</b><p>{detail}</p></div>;
}

function TeamIdeaOverview({ team }: { team: TeamDetail }) {
  const ideaTags = team.idea_tags ?? [];
  const imagePositions = team.idea_image_positions ?? [];
  return <article className="detail-card team-idea-panel">
    <span className="eyebrow">チームの元アイデア</span>
    <h1>{team.idea_title}</h1>
    <p className="team-idea-description">{team.idea_description}</p>
    {team.idea_background && <div className="team-idea-background"><b>背景・解決したいこと</b><p>{team.idea_background}</p></div>}
    {ideaTags.length > 0 && <div className="tag-row">{ideaTags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>}
    {imagePositions.length > 0 && <IdeaImageGallery idea={{ id: team.idea_id, title: team.idea_title, image_positions: imagePositions }}/>}
  </article>;
}

function TeamDecisionBoard({
  decisions, loading, error, myPublicId, leaderPublicId, saving, onCreate, onToggle,
}: {
  decisions: TeamDecision[]; loading: boolean; error?: unknown; myPublicId?: string; leaderPublicId: string; saving: boolean;
  onCreate: (title: string, body: string) => Promise<void>; onToggle: (decision: TeamDecision) => void;
}) {
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || !body.trim()) return;
    try {
      await onCreate(title.trim(), body.trim());
      setTitle("");
      setBody("");
    } catch {
      // Keep the draft in the form so it can be retried.
    }
  }
  return <section className="team-decisions">
    <div className="team-section-heading"><h2>アイデアのまとめ</h2><p>話し合いで決めたことや、次に考えることをチームで残せます。</p></div>
    <form className="team-decision-form" onSubmit={submit}>
      <label className="field-label" htmlFor="team-decision-title">項目</label>
      <input id="team-decision-title" className="text-input" value={title} onChange={event => setTitle(event.target.value)} placeholder="例：ゲームの基本ルール" maxLength={160} required/>
      <label className="field-label" htmlFor="team-decision-body">内容</label>
      <textarea id="team-decision-body" className="text-input text-area" value={body} onChange={event => setBody(event.target.value)} placeholder="決まったことや、検討中の内容を書いてください" maxLength={5000} required/>
      <button className="primary-button" type="submit" disabled={saving}>{saving ? "保存中…" : "まとめに追加"}</button>
    </form>
    {loading ? <p className="loading-state">まとめを読み込んでいます…</p> : error ? <EmptyState title="まとめを読み込めません" detail={errorMessage(error)}/> : decisions.length ? <div className="team-decision-list">{decisions.map(decision => {
      const canEdit = decision.author_public_id === myPublicId || leaderPublicId === myPublicId;
      return <article className="team-decision-card" key={decision.id}>
        <div className="team-decision-heading"><h3>{decision.title}</h3><button className={`decision-status ${decision.status === "decided" ? "is-decided" : ""}`} type="button" disabled={!canEdit || saving} onClick={() => onToggle(decision)}>{decision.status === "decided" ? "決定済み" : "検討中"}</button></div>
        <p>{decision.body}</p><small>{decision.author_name} ・ {relativeTime(decision.updated_at)}</small>
      </article>;
    })}</div> : <EmptyState title="まとめはまだありません" detail="話し合った内容を追加して、チームのアイデアを整理しましょう。"/>}
  </section>;
}

export default function ConnectedPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState<AppPage>("home");
  const [selectedIdeaId, setSelectedIdeaId] = useState("");
  const [selectedTeamId, setSelectedTeamId] = useState("");
  const [selectedProfileId, setSelectedProfileId] = useState("");
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [authPending, setAuthPending] = useState(false);
  const [authError, setAuthError] = useState("");
  const [localAuthAvailable, setLocalAuthAvailable] = useState(false);
  const [schoolEmail, setSchoolEmail] = useState("");
  const [homeTab, setHomeTab] = useState("おすすめ");
  const [query, setQuery] = useState("");
  const [groupQuery, setGroupQuery] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [recruitingOnly, setRecruitingOnly] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [draftTags, setDraftTags] = useState<string[]>([]);
  const [selectedImages, setSelectedImages] = useState<File[]>([]);
  const [savedDraftId, setSavedDraftId] = useState("");
  const [reply, setReply] = useState("");
  const [replyingTo, setReplyingTo] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [showTeamMembers, setShowTeamMembers] = useState(false);
  const [teamSection, setTeamSection] = useState<TeamSection>("idea");
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const replyInputRef = useRef<HTMLInputElement>(null);
  const savedDraftIdRef = useRef("");

  const notify = (message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2800);
  };

  const readRoute = () => {
    const url = new URL(window.location.href);
    const screen = url.searchParams.get("screen") as AppPage | null;
    const valid: AppPage[] = ["home", "search", "post", "notifications", "groups", "account", "detail", "talk", "userProfile", "myIdeas", "saved", "applications", "login"];
    setPage(screen && valid.includes(screen) ? screen : "home");
    setSelectedIdeaId(url.searchParams.get("idea") ?? "");
    setSelectedTeamId(url.searchParams.get("team") ?? "");
    setSelectedProfileId(url.searchParams.get("user") ?? "");
  };

  useEffect(() => {
    setLocalAuthAvailable(
      process.env.NODE_ENV === "development" &&
      ["localhost", "127.0.0.1"].includes(window.location.hostname),
    );
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setAuthReady(true); return; }
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (active) { setIsAuthenticated(Boolean(session?.user)); setAuthReady(true); }
    });
    void supabase.auth.getUser().then(({ data }) => {
      if (active) { setIsAuthenticated(Boolean(data.user)); setAuthReady(true); }
    }).catch(() => { if (active) setAuthReady(true); });
    return () => { active = false; subscription.unsubscribe(); if (toastTimer.current) clearTimeout(toastTimer.current); };
  }, []);

  useEffect(() => {
    readRoute();
    const url = new URL(window.location.href);
    const auth = url.searchParams.get("auth");
    if (auth === "error" || auth === "domain-error") {
      setPage("login");
      setAuthError(auth === "domain-error" ? "@ecc.ac.jp のメールアドレスでログインしてください。" : "ログインできませんでした。もう一度お試しください。");
      url.searchParams.delete("auth");
      window.history.replaceState({}, "", url.pathname + url.search + url.hash);
    }
    window.addEventListener("popstate", readRoute);
    return () => window.removeEventListener("popstate", readRoute);
  }, []);

  useEffect(() => {
    if (isAuthenticated) void queryClient.invalidateQueries({ queryKey: ["ideas"] });
  }, [isAuthenticated, queryClient]);

  useEffect(() => {
    setTeamSection("idea");
  }, [selectedTeamId]);

  useEffect(() => {
    if (authReady && page === "post" && !isAuthenticated) navigate("login");
  }, [authReady, isAuthenticated, page]);

  function navigate(next: AppPage, params: { idea?: string; team?: string; user?: string } = {}) {
    setPage(next);
    setSelectedIdeaId(params.idea ?? "");
    setSelectedTeamId(params.team ?? "");
    setSelectedProfileId(params.user ?? "");
    setToast("");
    const url = new URL(window.location.href);
    url.search = "";
    if (next !== "home") url.searchParams.set("screen", next);
    for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, value);
    window.history.pushState({}, "", url.pathname + url.search);
  }

  const toggleTag = (tag: string) => setSelectedTags(current => current.includes(tag) ? current.filter(value => value !== tag) : [...current, tag]);
  const feedQuery = useQuery(ideaFeedQuery(homeTab === "新着" ? "new" : "recommended"));
  const searchQuery = useQuery(ideaSearchQuery(query.trim()));
  const detailQuery = useQuery(ideaDetailQuery(selectedIdeaId));
  const proposals = useQuery(proposalsByIdeaQuery(selectedIdeaId));
  const repliesQuery = useQuery(proposalRepliesQuery(replyingTo));
  const myIdeas = useQuery({ ...myIdeasQuery(), enabled: isAuthenticated && authReady });
  const savedIdeas = useQuery({ ...bookmarksQuery(), enabled: isAuthenticated && authReady });
  const me = useQuery({ queryKey: ["me"], queryFn: sparkApi.me, enabled: isAuthenticated && authReady });
  const teams = useQuery({ queryKey: ["teams", "mine"], queryFn: sparkApi.teams, enabled: isAuthenticated && authReady });
  const teamDetail = useQuery({ queryKey: ["teams", selectedTeamId], queryFn: () => sparkApi.team(selectedTeamId), enabled: isAuthenticated && Boolean(selectedTeamId) });
  const teamMessages = useQuery({ queryKey: ["teams", selectedTeamId, "messages"], queryFn: () => sparkApi.teamMessages(selectedTeamId), enabled: isAuthenticated && page === "talk" && Boolean(selectedTeamId), refetchInterval: 10_000 });
  const teamDecisions = useQuery({ queryKey: ["teams", selectedTeamId, "decisions"], queryFn: () => sparkApi.teamDecisions(selectedTeamId), enabled: isAuthenticated && page === "talk" && teamSection === "decisions" && Boolean(selectedTeamId) });
  const notifications = useQuery({ queryKey: ["notifications"], queryFn: sparkApi.notifications, enabled: isAuthenticated && page === "notifications" });
  const invitations = useQuery({ queryKey: ["invitations"], queryFn: sparkApi.invitations, enabled: isAuthenticated && page === "notifications" });
  const publicProfile = useQuery({ queryKey: ["users", selectedProfileId], queryFn: () => sparkApi.publicProfile(selectedProfileId), enabled: Boolean(selectedProfileId) && page === "userProfile" });
  const applications = useQuery({ queryKey: ["applications", "mine"], queryFn: sparkApi.myApplications, enabled: isAuthenticated && authReady, refetchInterval: page === "applications" ? 15_000 : false });
  const ideaApplications = useQuery({ queryKey: ["ideas", selectedIdeaId, "applications"], queryFn: () => sparkApi.ideaApplications(selectedIdeaId), enabled: isAuthenticated && page === "detail" && Boolean(detailQuery.data && me.data?.public_id === detailQuery.data.author_public_id) });

  useEffect(() => {
    if (page === "applications" && isAuthenticated) void queryClient.refetchQueries({ queryKey: ["applications", "mine"], type: "active" });
  }, [page, isAuthenticated, queryClient]);

  const invalidateIdeas = () => queryClient.invalidateQueries({ queryKey: ["ideas"] });
  const likeMutation = useMutation({ mutationFn: ({ idea, active }: { idea: Idea; active: boolean }) => sparkApi.likeIdea(idea.id, active), onSuccess: invalidateIdeas, onError: error => notify(errorMessage(error)) });
  const saveMutation = useMutation({ mutationFn: ({ idea, active }: { idea: Idea; active: boolean }) => sparkApi.bookmarkIdea(idea.id, active), onSuccess: invalidateIdeas, onError: error => notify(errorMessage(error)) });
  const createIdeaMutation = useMutation({
    mutationFn: async () => {
      let ideaId = savedDraftIdRef.current;
      if (ideaId) {
        if (selectedImages.length) throw new ApiError("下書きは保存済みです。画像を外して投稿を再試行してください。", 409);
        return sparkApi.publishIdea(ideaId);
      }
      const draft = await sparkApi.createIdea({ title: title.trim(), description: description.trim(), tags: draftTags, status: "draft", max_members: 4 });
      ideaId = draft.id;
      savedDraftIdRef.current = ideaId;
      setSavedDraftId(ideaId);
      for (const file of selectedImages) await sparkApi.uploadIdeaImage(ideaId, file);
      return sparkApi.publishIdea(ideaId);
    },
    onSuccess: async idea => { await invalidateIdeas(); savedDraftIdRef.current = ""; setSavedDraftId(""); setTitle(""); setDescription(""); setDraftTags([]); setSelectedImages([]); setHomeTab("新着"); navigate("detail", { idea: idea.id }); notify("アイデアを投稿しました"); },
    onError: error => notify(errorMessage(error)),
  });
  const applyMutation = useMutation({
    mutationFn: (ideaId: string) => sparkApi.apply(ideaId, "一緒に作りたいです。参加を希望します。"),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["applications", "mine"] }); notify("参加申請を送りました"); },
    onError: error => notify(errorMessage(error)),
  });
  const withdrawApplicationMutation = useMutation({
    mutationFn: (applicationId: string) => sparkApi.withdrawApplication(applicationId),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["applications", "mine"] }); notify("参加申請を取り消しました"); },
    onError: error => notify(errorMessage(error)),
  });
  const approveApplicationMutation = useMutation({
    mutationFn: (applicationId: string) => sparkApi.approveApplication(applicationId),
    onSuccess: async team => { await Promise.all([queryClient.invalidateQueries({ queryKey: ["ideas", selectedIdeaId, "applications"] }), queryClient.invalidateQueries({ queryKey: ["teams"] }), invalidateIdeas()]); notify("参加申請を承認しました"); navigate("talk", { team: team.id }); },
    onError: error => notify(errorMessage(error)),
  });
  const rejectApplicationMutation = useMutation({
    mutationFn: (applicationId: string) => sparkApi.rejectApplication(applicationId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ideas", selectedIdeaId, "applications"] }),
    onError: error => notify(errorMessage(error)),
  });
  const proposalMutation = useMutation({
    mutationFn: ({ ideaId, body, proposalId }: { ideaId: string; body: string; proposalId: string }) => proposalId ? sparkApi.createProposalReply(proposalId, body) : sparkApi.createProposal(ideaId, body),
    onSuccess: async result => {
      setReply("");
      await Promise.all([queryClient.invalidateQueries({ queryKey: ["ideas", selectedIdeaId, "proposals"] }), queryClient.invalidateQueries({ queryKey: ["proposals", replyingTo, "replies"] }), invalidateIdeas()]);
      notify("返信を投稿しました");
    },
    onError: error => notify(errorMessage(error)),
  });
  const adoptMutation = useMutation({ mutationFn: (proposalId: string) => sparkApi.adoptProposal(proposalId), onSuccess: () => queryClient.invalidateQueries({ queryKey: ["ideas", selectedIdeaId, "proposals"] }), onError: error => notify(errorMessage(error)) });
  const messageMutation = useMutation({
    mutationFn: (body: string) => sparkApi.sendTeamMessage(selectedTeamId, body, crypto.randomUUID()),
    onSuccess: () => { setChatInput(""); void queryClient.invalidateQueries({ queryKey: ["teams", selectedTeamId, "messages"] }); },
    onError: error => notify(errorMessage(error)),
  });
  const createTeamDecisionMutation = useMutation({
    mutationFn: ({ title, body }: { title: string; body: string }) => sparkApi.createTeamDecision(selectedTeamId, title, body),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["teams", selectedTeamId, "decisions"] }); notify("まとめに追加しました"); },
    onError: error => notify(errorMessage(error)),
  });
  const updateTeamDecisionMutation = useMutation({
    mutationFn: (decision: TeamDecision) => sparkApi.updateTeamDecision(decision.id, decision.status === "decided" ? "undecided" : "decided"),
    onSuccess: async () => { await queryClient.invalidateQueries({ queryKey: ["teams", selectedTeamId, "decisions"] }); notify("状態を更新しました"); },
    onError: error => notify(errorMessage(error)),
  });
  const invitationMutation = useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) => sparkApi.respondToInvitation(id, accept),
    onSuccess: (team, variables) => { void queryClient.invalidateQueries({ queryKey: ["invitations"] }); void queryClient.invalidateQueries({ queryKey: ["teams"] }); if (variables.accept) { void invalidateIdeas(); navigate("talk", { team: team.id }); notify("招待を承認しました"); } else notify("招待を辞退しました"); },
    onError: error => notify(errorMessage(error)),
  });
  const notificationReadMutation = useMutation({
    mutationFn: (id: string) => sparkApi.markNotificationRead(id),
    onSuccess: () => { void queryClient.invalidateQueries({ queryKey: ["notifications"] }); void queryClient.invalidateQueries({ queryKey: ["applications", "mine"] }); void queryClient.invalidateQueries({ queryKey: ["teams"] }); void invalidateIdeas(); },
    onError: error => notify(errorMessage(error)),
  });

  async function signInWithMicrosoft() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setAuthError("ログイン設定がありません。"); return; }
    setAuthError(""); setAuthPending(true);
    const email = schoolEmail.trim();
    const { error } = await supabase.auth.signInWithOAuth({ provider: "azure", options: { scopes: "email", redirectTo: `${window.location.origin}/auth/callback`, ...(email ? { queryParams: { login_hint: email } } : {}) } });
    if (error) { setAuthError("ログインを開始できませんでした。もう一度お試しください。"); setAuthPending(false); }
  }

  async function signInWithLocalTestAccount() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase || !localAuthAvailable) return;
    setAuthError("");
    setAuthPending(true);
    const email = `backend-test-${crypto.randomUUID().slice(0, 8)}@ecc.ac.jp`;
    const password = `${crypto.randomUUID()}Aa1!`;
    try {
      const { data, error } = await supabase.auth.signUp({ email, password });
      if (error || !data.session) {
        setAuthError("ローカルテストログインに失敗しました。Supabaseを起動し、メール確認を無効にしてください。");
        return;
      }
      setIsAuthenticated(true);
      setAuthReady(true);
      navigate("home");
    } catch {
      setAuthError("ローカルテストログインに失敗しました。Supabaseを起動し、メール確認を無効にしてください。");
    } finally {
      setAuthPending(false);
    }
  }

  async function signOut() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setAuthPending(true);
    const { error } = await supabase.auth.signOut({ scope: "local" });
    setAuthPending(false);
    if (error) { notify("ログアウトできませんでした"); return; }
    setIsAuthenticated(false); navigate("home");
  }

  function submitIdea(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!title.trim() || !description.trim()) { notify("タイトルと説明を入力してください"); return; }
    if (!isAuthenticated) { navigate("login"); return; }
    createIdeaMutation.mutate();
  }
  function selectImages(files: FileList | null) {
    if (!files) return;
    const next = Array.from(files);
    if (next.length > 5) { notify("画像は最大5枚までです"); return; }
    if (next.some(file => !["image/jpeg", "image/png", "image/webp"].includes(file.type))) { notify("JPEG、PNG、WebP画像を選んでください"); return; }
    if (next.some(file => file.size > 10 * 1024 * 1024)) { notify("画像は1枚10MB以下にしてください"); return; }
    setSelectedImages(next);
  }
  function submitReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reply.trim() || !selectedIdeaId) return;
    if (!isAuthenticated) { navigate("login"); return; }
    proposalMutation.mutate({ ideaId: selectedIdeaId, body: reply.trim(), proposalId: replyingTo });
  }
  function startDirectReply() {
    setReplyingTo("");
    window.requestAnimationFrame(() => replyInputRef.current?.focus());
  }
  function handleReplyKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!replyingTo || event.key !== "Backspace") return;
    const input = event.currentTarget;
    if ((input.selectionStart ?? 0) !== 0 || (input.selectionEnd ?? 0) !== 0) return;
    event.preventDefault();
    setReplyingTo("");
  }
  function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chatInput.trim() || !selectedTeamId) return;
    messageMutation.mutate(chatInput.trim());
  }
  function openIdea(idea: Idea) { setReplyingTo(""); navigate("detail", { idea: idea.id }); }
  function openIdeaById(ideaId: string) { setReplyingTo(""); navigate("detail", { idea: ideaId }); }
  function openTeam(teamId: string) { setShowTeamMembers(false); setTeamSection("idea"); navigate("talk", { team: teamId }); }
  function handleLike(idea: Idea) { if (!isAuthenticated) { navigate("login"); return; } likeMutation.mutate({ idea, active: !idea.is_liked }); }
  function handleSave(idea: Idea) { if (!isAuthenticated) { navigate("login"); return; } saveMutation.mutate({ idea, active: !idea.is_bookmarked }); }
  function handleJoin(ideaId: string) { if (!isAuthenticated) { navigate("login"); return; } applyMutation.mutate(ideaId); }

  const selectedIdeas = page === "search"
    ? (query.trim() ? searchQuery.data?.items ?? [] : feedQuery.data?.items ?? [])
    : page === "myIdeas" ? myIdeas.data?.items ?? []
      : page === "saved" ? savedIdeas.data?.items ?? []
        : feedQuery.data?.items ?? [];
  const selectedGenreTags = useMemo(() => selectedTags.filter(tag => tag !== "募集中"), [selectedTags]);
  const visibleIdeas = useMemo(() => selectedIdeas.filter(idea =>
    (!(page === "home" || page === "search") || !me.data?.public_id || idea.author_public_id !== me.data.public_id) &&
    (!selectedGenreTags.length || selectedGenreTags.some(tag => idea.tags.includes(tag))) &&
    (page !== "search" || !recruitingOnly || idea.status === "recruiting")
  ), [selectedIdeas, selectedGenreTags, page, me.data?.public_id, recruitingOnly]);
  const activeIdea = detailQuery.data;
  const proposalItems: Proposal[] = proposals.data ?? [];
  const replyTarget = proposalItems.find(item => item.id === replyingTo);
  const activeApplication = applications.data?.find(application => application.idea_id === activeIdea?.id && ["pending", "approved"].includes(application.status));
  const teamName = teamDetail.data?.idea_title ?? teams.data?.find(team => team.id === selectedTeamId)?.idea_title ?? "チーム";
  const messages = [...(teamMessages.data?.items ?? [])].reverse();
  const notificationItems = (notifications.data?.items ?? []).filter(item => item.kind !== "invitation");
  const invitationItems = invitations.data ?? [];
  const homeTabs = ["おすすめ", "新着"];
  const nav = <nav className="bottom-nav" aria-label="メインメニュー">{([["home", "ホーム", "home"], ["search", "検索", "search"], ["post", "投稿", "plus"], ["notifications", "通知", "bell"], ["groups", "グループ", "group"]] as [AppPage, string, string][]).map(([target, label, icon]) => <button key={target} className={`nav-item nav-item-${target} ${page === target ? "nav-active" : ""}`} onClick={() => navigate(target)} aria-label={label} aria-current={page === target ? "page" : undefined}><span className="nav-icon-wrap"><Icon name={icon} size={21} strokeWidth={page === target ? (["search", "post"].includes(target) ? 2.8 : 2.5) : 1.8}/></span><span className="nav-label">{label}</span></button>)}</nav>;
  const bottomHidden = ["talk", "detail", "account", "userProfile"].includes(page);
  const feedBusy = page === "search" && query.trim() ? searchQuery.isPending : feedQuery.isPending;
  const feedError = page === "search" && query.trim() ? searchQuery.error : feedQuery.error;

  if (page === "login") return <main className="viewport"><section className="app-shell login-shell"><div className="login-content"><div className="login-brand"><h1>Waku</h1><p className="eyebrow">ECC_IoT部内用アイデアSNS</p></div><p className="login-copy">学校のメールアドレスでログインしてください</p><label className="field-label" htmlFor="school-email">学校のメールアドレス</label><input id="school-email" className="text-input" type="email" placeholder="name@ecc.ac.jp" value={schoolEmail} onChange={event => setSchoolEmail(event.target.value)}/><button className="primary-button microsoft-button" disabled={authPending} onClick={signInWithMicrosoft}><span className="microsoft-mark"><i/><i/><i/><i/></span>{authPending ? "接続中…" : "Microsoftアカウントでログイン"}</button>{localAuthAvailable && <button className="text-link" disabled={authPending} onClick={signInWithLocalTestAccount}>{authPending ? "接続中…" : "ローカルテストログイン"}</button>}{authError && <p className="auth-error" role="alert">{authError}</p>}<button className="text-link" onClick={() => navigate("home")}>ログインせずに見る</button></div></section></main>;

  const pageTitle = page === "home" ? "ホーム" : page === "search" ? "検索" : page === "post" ? "アイデアを投稿" : page === "notifications" ? "通知" : page === "groups" ? "グループ" : page === "account" ? "アカウント" : page === "detail" ? "詳細" : page === "talk" ? teamName : page === "userProfile" ? "ユーザー" : page === "myIdeas" ? "自分の投稿" : page === "applications" ? "参加申請" : "保存した投稿";

  return <main className="viewport"><section className="app-shell">
    {page === "talk" ? <header className="topbar team-topbar talk-topbar"><button className="icon-button back-button" aria-label="戻る" onClick={() => navigate("groups")}><Icon name="back"/></button><span className="team-mark">{teamName.slice(0, 1)}</span><div className="team-heading"><b>{teamName}</b><button className="team-members-toggle" aria-expanded={showTeamMembers} onClick={() => setShowTeamMembers(value => !value)}>チームメンバー {teamDetail.data?.members.length ?? "…"}人</button></div></header>
      : <Header title={pageTitle} onBack={page === "myIdeas" || page === "saved" || page === "applications" ? () => navigate("account") : ["detail", "account", "userProfile"].includes(page) ? () => navigate("home") : undefined} onProfile={["home", "search", "notifications", "groups"].includes(page) ? () => navigate("account") : undefined}/>}
    {page === "talk" && showTeamMembers && <div className="team-members-popover" aria-label="現在のチームメンバー">{(teamDetail.data?.members ?? []).map(member => <button className="team-member" key={member.public_id} onClick={() => { setShowTeamMembers(false); navigate("userProfile", { user: member.public_id }); }}><Avatar name={member.anonymous_name}/><span>{member.anonymous_name}</span></button>)}</div>}
    <div className={`screen-scroll ${bottomHidden ? "scroll-chat" : ""} ${page === "talk" && teamSection !== "talk" ? "scroll-team-info" : ""} ${page === "detail" ? "scroll-detail" : ""} ${["account", "myIdeas", "saved", "applications"].includes(page) ? "scroll-account" : ""} ${page === "userProfile" ? "scroll-profile" : ""}`} key={page}>
      {page === "home" && <><Tabs className="home-tabs" items={homeTabs} selected={homeTab} onSelect={setHomeTab}/>{feedBusy ? <p className="loading-state">アイデアを読み込んでいます…</p> : feedError ? <EmptyState title="読み込みに失敗しました" detail={errorMessage(feedError)}/> : <div className="feed-list">{visibleIdeas.map(idea => <FeedCard key={idea.id} idea={idea} onOpen={() => openIdea(idea)} onJoin={() => handleJoin(idea.id)} onLike={() => handleLike(idea)} onSave={() => handleSave(idea)} applicationStatus={applications.data?.find(item => item.idea_id === idea.id)?.status} currentUserId={me.data?.public_id}/>)}</div>}{!feedBusy && !feedError && !visibleIdeas.length && <EmptyState title="まだアイデアがありません" detail="最初のアイデアを投稿して、仲間を集めましょう。"/>}<button className="quiet-link" onClick={() => navigate("search")}>アイデアをもっと見る <span>→</span></button></>}

      {page === "search" && <><div className="search-box"><Icon name="search" size={19}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="アイデアを検索" aria-label="アイデアを検索"/>{query && <button className="clear-button" onClick={() => setQuery("")} aria-label="検索をクリア"><Icon name="close" size={16}/></button>}</div><div className="chips-row"><button className={`filter-chip ${recruitingOnly ? "chip-selected" : ""}`} aria-pressed={recruitingOnly} onClick={() => setRecruitingOnly(value => !value)}>募集中</button>{tagOptions.map(tag => <button key={tag} className={`filter-chip ${selectedTags.includes(tag) ? "chip-selected" : ""}`} aria-pressed={selectedTags.includes(tag)} onClick={() => toggleTag(tag)}>{tag}</button>)}</div><div className="result-row"><span>検索結果 <b>{visibleIdeas.length}</b>件</span><span>キーワード検索</span></div>{feedBusy ? <p className="loading-state">検索しています…</p> : feedError ? <EmptyState title="検索に失敗しました" detail={errorMessage(feedError)}/> : <div className="feed-list search-results">{visibleIdeas.map(idea => <FeedCard key={idea.id} idea={idea} onOpen={() => openIdea(idea)} onJoin={() => handleJoin(idea.id)} onLike={() => handleLike(idea)} onSave={() => handleSave(idea)} currentUserId={me.data?.public_id}/>)}</div>}{!feedBusy && !feedError && !visibleIdeas.length && <EmptyState title="アイデアが見つかりません" detail="検索語やタグを変えてみてください。"/>}</>}

      {page === "post" && <form className="post-form" onSubmit={submitIdea}><label className="field-label" htmlFor="idea-title">タイトル <b>*</b></label><input id="idea-title" className="text-input" value={title} onChange={event => setTitle(event.target.value)} placeholder="アイデア名" maxLength={80} required/><div className="label-row"><label className="field-label" htmlFor="idea-description">説明 <b>*</b></label><span>{description.length}/500</span></div><textarea id="idea-description" className="text-input text-area" value={description} onChange={event => setDescription(event.target.value)} placeholder="アイデアの概要や、解決したい課題を書いてください" maxLength={500} required/><button className="upload-panel" type="button" onClick={() => fileRef.current?.click()}><span className="upload-icon"><Icon name="upload" size={19}/></span><span><b>{selectedImages.length ? `${selectedImages.length}枚の画像を選択中` : "画像を追加（任意）"}</b><small>JPEG、PNG、WebP・最大5枚／各10MB</small></span><span className="upload-plus"><Icon name="plus" size={20}/></span></button><input ref={fileRef} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={event => selectImages(event.target.files)}/>{selectedImages.length > 0 && <div className="selected-image-list">{selectedImages.map((file, index) => <div key={`${file.name}-${file.lastModified}`}><span>{file.name}</span><button type="button" aria-label={`${file.name}を削除`} onClick={() => setSelectedImages(current => current.filter((_, itemIndex) => itemIndex !== index))}><Icon name="close" size={14}/></button></div>)}</div>}{savedDraftId && <p className="auth-error" role="alert">下書きは保存されています。画像を外すと、下書きを投稿できます。</p>}<label className="field-label tag-label">ジャンル・技術（任意）</label><div className="chips-row tag-picker">{tagOptions.map(tag => <button type="button" key={tag} className={`filter-chip ${draftTags.includes(tag) ? "chip-selected" : ""}`} onClick={() => setDraftTags(current => current.includes(tag) ? current.filter(value => value !== tag) : [...current, tag])}>{tag}</button>)}</div><button className="primary-button publish-button" disabled={createIdeaMutation.isPending} type="submit">{createIdeaMutation.isPending ? "投稿中…" : "アイデアを投稿する"}</button></form>}

      {page === "notifications" && <div className="notification-list">{!isAuthenticated && <EmptyState title="通知を見るにはログインしてください" detail="参加申請やチーム招待がここに届きます。"/>}{isAuthenticated && invitationItems.map(invitation => <InviteCard key={invitation.id} name={invitation.inviter_name} project={invitation.idea_title} message={invitation.message} onOpen={() => notify("招待を承認するとチームに参加できます。")} onRespond={accept => invitationMutation.mutate({ id: invitation.id, accept })}/ >)}{isAuthenticated && notificationItems.map(item => <button className="notification-card" key={item.id} onClick={() => { notificationReadMutation.mutate(item.id); if (item.reference_type === "idea" && item.reference_id) openIdeaById(item.reference_id); else if (item.reference_type === "team" && item.reference_id) openTeam(item.reference_id); }}><span className="notification-type-icon"><Icon name={item.kind === "invitation" ? "addUser" : "chat"} size={22}/></span><span className="notification-copy"><b>{item.title}</b><span>{item.body}</span><small>{relativeTime(item.created_at)}</small></span>{!item.read_at && <span className="unread-dot"/>}</button>)}{isAuthenticated && invitations.isFetched && notifications.isFetched && !invitationItems.length && !notificationItems.length && <EmptyState title="通知はありません" detail="新しい参加申請やチームの動きがここに表示されます。"/>}</div>}

      {page === "groups" && <><div className="search-box group-search"><Icon name="search" size={19}/><input value={groupQuery} onChange={event => setGroupQuery(event.target.value)} placeholder="グループを検索" aria-label="グループを検索"/></div>{!isAuthenticated && <EmptyState title="グループを見るにはログインしてください" detail="参加したチームのトークがここに表示されます。"/>}{(teams.data ?? []).filter(team => team.idea_title.toLowerCase().includes(groupQuery.toLowerCase())).map(team => <button className="group-row" key={team.id} onClick={() => openTeam(team.id)}><span className="team-mark">{team.idea_title.slice(0, 1)}</span><span className="group-row-copy"><b>{team.idea_title}</b><small>チームメンバー {team.member_count}/{team.max_members}人</small></span><time>›</time></button>)}{isAuthenticated && teams.isFetched && !teams.data?.length && <EmptyState title="参加中のチームはありません" detail="アイデアの「一緒に作りたい」から参加申請できます。"/>}</>}

      {page === "account" && <><div className="account-profile"><div className="account-avatar">匿</div><div><h2>{me.data?.anonymous_name ?? "匿名ユーザー"}</h2><p>{!authReady ? "ログイン状態を確認しています" : isAuthenticated ? "Microsoft アカウントでログイン中" : "アカウント情報はログイン後に表示されます"}</p></div></div><div className="account-links"><button className="account-link" onClick={() => navigate("myIdeas")}><span>自分の投稿</span><Icon name="chevronRight" size={18}/></button><button className="account-link" onClick={() => navigate("saved")}><span>保存した投稿</span><Icon name="chevronRight" size={18}/></button><button className="account-link" onClick={() => navigate("applications")}><span>参加申請</span><Icon name="chevronRight" size={18}/></button></div><button className="logout-button" disabled={!authReady || authPending} onClick={() => isAuthenticated ? void signOut() : navigate("login")}>{isAuthenticated ? "ログアウト" : "ログイン"}</button></>}

      {page === "myIdeas" && (isAuthenticated ? <IdeaCollection loading={myIdeas.isPending} ideas={myIdeas.data?.items ?? []} meId={me.data?.public_id} onOpen={openIdea} onLike={handleLike} onSave={handleSave} onJoin={handleJoin} statusFor={id => applications.data?.find(item => item.idea_id === id)?.status}/> : <EmptyState title="自分のアイデアを見るにはログインしてください" detail="ログイン後に投稿したアイデアを確認できます。"/>)}
      {page === "saved" && (isAuthenticated ? <IdeaCollection loading={savedIdeas.isPending} ideas={savedIdeas.data?.items ?? []} meId={me.data?.public_id} onOpen={openIdea} onLike={handleLike} onSave={handleSave} onJoin={handleJoin} statusFor={id => applications.data?.find(item => item.idea_id === id)?.status}/> : <EmptyState title="保存したアイデアを見るにはログインしてください" detail="ログイン後に保存機能を利用できます。"/>)}
      {page === "applications" && (isAuthenticated ? <ApplicationCollection loading={applications.isPending} applications={applications.data ?? []} onOpen={openIdeaById} onWithdraw={id => withdrawApplicationMutation.mutate(id)}/> : <EmptyState title="参加申請を見るにはログインしてください" detail="ログイン後に申請の確認や取り消しができます。"/>)}

      {page === "detail" && (detailQuery.isPending ? <p className="loading-state">アイデアを読み込んでいます…</p> : activeIdea ? <IdeaDetailView idea={activeIdea} proposals={proposalItems} proposalsLoading={proposals.isPending} replyingTo={replyingTo} replies={repliesQuery.data ?? []} isOwner={me.data?.public_id === activeIdea.author_public_id} applicationStatus={activeApplication?.status} applicationPending={applyMutation.isPending} onLike={() => handleLike(activeIdea)} onSave={() => handleSave(activeIdea)} onJoin={() => handleJoin(activeIdea.id)} onDirectReply={startDirectReply} onToggleReplies={proposalId => setReplyingTo(current => current === proposalId ? "" : proposalId)} onAdopt={proposalId => adoptMutation.mutate(proposalId)}/> : <EmptyState title="アイデアを表示できません" detail={errorMessage(detailQuery.error)}/>)}

      {page === "detail" && activeIdea && me.data?.public_id === activeIdea.author_public_id && <OwnerApplications loading={ideaApplications.isPending} applications={ideaApplications.data ?? []} onApprove={id => approveApplicationMutation.mutate(id)} onReject={id => rejectApplicationMutation.mutate(id)}/>}

      {page === "talk" && <>{teamDetail.isPending ? <p className="loading-state">チームを読み込んでいます…</p> : teamDetail.data ? <>
        <Tabs className="team-section-tabs" items={["元アイデア", "トーク", "まとめ"]} selected={teamSection === "idea" ? "元アイデア" : teamSection === "talk" ? "トーク" : "まとめ"} onSelect={value => setTeamSection(value === "元アイデア" ? "idea" : value === "トーク" ? "talk" : "decisions")}/>
        {teamSection === "idea" && <TeamIdeaOverview team={teamDetail.data}/>}
        {teamSection === "talk" && (teamMessages.isPending ? <p className="loading-state">トークを読み込んでいます…</p> : <><aside className="conversation-context"><Icon name="megaphone" size={18} strokeWidth={1.9}/><span>このトークでアイデアを詰めてください</span></aside><div className="messages-list">{messages.map(message => message.sender_public_id === me.data?.public_id ? <OutgoingMessage key={message.id} message={message.body} time={relativeTime(message.created_at)}/> : <IncomingMessage key={message.id} name={message.sender_name} message={message.body} time={relativeTime(message.created_at)}/>)}{!messages.length && <EmptyState title="トークを始めましょう" detail="最初のメッセージを送るとチームに通知されます。"/>}</div></>)}
        {teamSection === "decisions" && <TeamDecisionBoard decisions={teamDecisions.data ?? []} loading={teamDecisions.isPending} error={teamDecisions.error} myPublicId={me.data?.public_id} leaderPublicId={teamDetail.data.leader_public_id} saving={createTeamDecisionMutation.isPending || updateTeamDecisionMutation.isPending} onCreate={async (title, body) => { await createTeamDecisionMutation.mutateAsync({ title, body }); }} onToggle={decision => updateTeamDecisionMutation.mutate(decision)}/>}
      </> : <EmptyState title="チームを表示できません" detail={errorMessage(teamDetail.error)}/>}</>}

      {page === "userProfile" && <>{publicProfile.data ? <div className="anonymous-profile"><Avatar name={publicProfile.data.anonymous_name} size="large"/><div className="anonymous-profile-copy"><h1>{publicProfile.data.anonymous_name}</h1><p>公開中のアイデア {publicProfile.data.ideas.length}件</p></div><div className="anonymous-profile-section"><b>投稿したアイデア</b>{publicProfile.data.ideas.map(idea => <button key={idea.id} onClick={() => openIdea(idea)}>{idea.title}</button>)}</div></div> : publicProfile.isPending ? <p className="loading-state">プロフィールを読み込んでいます…</p> : <EmptyState title="プロフィールを表示できません" detail={errorMessage(publicProfile.error)}/>}</>}
    </div>

    {page === "detail" && activeIdea && (isAuthenticated ? <form className="reply-composer detail-composer" onSubmit={submitReply}><Avatar name={me.data?.anonymous_name ?? "匿名ユーザー"} size="small"/><div className="reply-input-wrap">{replyTarget && <span className="reply-mention">@{replyTarget.author_name}</span>}<input ref={replyInputRef} value={reply} onChange={event => setReply(event.target.value)} onKeyDown={handleReplyKeyDown} placeholder={replyTarget ? "返信" : "アイデアに提案する"} aria-label="アイデアに提案する"/></div><button className="round-send" type="submit" disabled={proposalMutation.isPending} aria-label="返信を送る"><Icon name="send" size={16}/></button></form> : <div className="reply-composer detail-composer guest-composer"><button className="text-link" onClick={() => navigate("login")}>ログインして提案する</button></div>)}
    {page === "talk" && teamSection === "talk" && <form className="message-composer" onSubmit={submitMessage}><input value={chatInput} onChange={event => setChatInput(event.target.value)} placeholder="メッセージを入力" aria-label="メッセージを入力"/><button type="submit" className="round-send" disabled={messageMutation.isPending} aria-label="メッセージを送る"><Icon name="send" size={16}/></button></form>}
    {!bottomHidden && nav}
    {toast && <div className="toast" role="status">{toast}</div>}
  </section></main>;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : "時間をおいてもう一度お試しください。";
}

function IdeaCollection({ loading, ideas, meId, onOpen, onLike, onSave, onJoin, statusFor }: { loading: boolean; ideas: Idea[]; meId?: string; onOpen: (idea: Idea) => void; onLike: (idea: Idea) => void; onSave: (idea: Idea) => void; onJoin: (id: string) => void; statusFor: (id: string) => string | undefined }) {
  if (loading) return <p className="loading-state">アイデアを読み込んでいます…</p>;
  if (!ideas.length) return <EmptyState title="アイデアはありません" detail="投稿または保存したアイデアがここに表示されます。"/>;
  return <div className="feed-list">{ideas.map(idea => <FeedCard key={idea.id} idea={idea} onOpen={() => onOpen(idea)} onLike={() => onLike(idea)} onSave={() => onSave(idea)} onJoin={() => onJoin(idea.id)} applicationStatus={statusFor(idea.id)} currentUserId={meId}/>)}</div>;
}

function IdeaDetailView({ idea, proposals, proposalsLoading, replyingTo, replies, isOwner, applicationStatus, applicationPending, onLike, onSave, onJoin, onDirectReply, onToggleReplies, onAdopt }: {
  idea: Idea; proposals: Proposal[]; proposalsLoading: boolean; replyingTo: string; replies: ProposalReply[]; isOwner: boolean;
  applicationStatus?: string; applicationPending: boolean; onLike: () => void; onSave: () => void; onJoin: () => void; onDirectReply: () => void;
  onToggleReplies: (proposalId: string) => void; onAdopt: (proposalId: string) => void;
}) {
  const statusLabel = idea.status === "recruiting" ? "募集中" : idea.status === "draft" ? "下書き" : idea.status === "archived" ? "アーカイブ" : "募集終了";
  return <>
    <article className="detail-card">
      <div className="detail-author"><Avatar name={idea.author_name} size="small"/><span className="detail-author-identity"><span>{isOwner ? "自分" : idea.author_name}</span></span><span className="detail-time">{relativeTime(idea.created_at)}</span><span className={`status-badge ${idea.status !== "recruiting" ? "status-closed" : ""}`}>{statusLabel}</span></div>
      <h1>{idea.title}</h1>
      <p className="detail-description">{idea.description}</p>
      <IdeaImageGallery idea={idea}/>
      <div className="tag-row">{idea.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>
      <div className="detail-stats">
        <button aria-label="アイデアに返信" onClick={onDirectReply}><Icon name="chat" size={16}/> {proposals.length}</button>
        <button className={idea.is_liked ? "liked" : ""} aria-label="いいね" aria-pressed={idea.is_liked} onClick={onLike}><Icon name="heart" size={17} filled={idea.is_liked}/> {idea.likes}</button>
        <button className={idea.is_bookmarked ? "saved" : ""} aria-label="保存" aria-pressed={idea.is_bookmarked} onClick={onSave}><Icon name="bookmark" size={16} filled={idea.is_bookmarked}/> {idea.is_bookmarked ? "保存済み" : "保存"}</button>
      </div>
      {!isOwner && idea.status === "recruiting" && <button className={`primary-button detail-join ${applicationStatus ? "invite-sent" : ""}`} disabled={Boolean(applicationStatus) || applicationPending} onClick={onJoin}>{applicationStatus === "approved" ? "参加済み" : applicationStatus === "pending" ? "参加申請中" : "一緒に作りたい"}</button>}
    </article>
    {proposalsLoading ? <p className="loading-state">提案を読み込んでいます…</p> : <div className="reply-list">{proposals.map(proposal => <ProposalCard key={proposal.id} proposal={proposal} replies={replyingTo === proposal.id ? replies : []} showReplies={replyingTo === proposal.id} isOwner={isOwner} onToggleReplies={() => onToggleReplies(proposal.id)} onAdopt={() => onAdopt(proposal.id)}/>)}{!proposals.length && <EmptyState title="提案はまだありません" detail="最初の提案を送って、アイデアを一緒に育てましょう。"/>}</div>}
  </>;
}

function ApplicationCollection({ loading, applications, onOpen, onWithdraw }: { loading: boolean; applications: { id: string; idea_id: string; idea_title?: string; message: string; status: string }[]; onOpen: (id: string) => void; onWithdraw: (id: string) => void }) {
  if (loading) return <p className="loading-state">参加申請を読み込んでいます…</p>;
  const visibleApplications = applications.filter(application => application.status !== "approved");
  if (!visibleApplications.length) return <EmptyState title="参加申請はありません" detail="承認された申請はここから消えます。気になるアイデアの詳細から参加を希望できます。"/>;
  return <div className="application-list">{visibleApplications.map(application => <article className="application-row" key={application.id}><button onClick={() => onOpen(application.idea_id)}><b>{application.idea_title ?? "アイデア"}</b><span>{application.message}</span><small>状態：{application.status === "pending" ? "確認待ち" : application.status === "rejected" ? "見送り" : "取り消し済み"}</small></button>{application.status === "pending" && <button className="decline-button" onClick={() => onWithdraw(application.id)}>取り消す</button>}</article>)}</div>;
}

function OwnerApplications({ loading, applications, onApprove, onReject }: { loading: boolean; applications: { id: string; user_name?: string; message: string; status: string }[]; onApprove: (id: string) => void; onReject: (id: string) => void }) {
  const pending = applications.filter(application => application.status === "pending");
  return <section className="owner-applications"><div className="reply-heading"><h2>参加申請</h2><span>{pending.length}件</span></div>{loading ? <p className="loading-state">申請を読み込んでいます…</p> : pending.length ? pending.map(application => <article className="application-row" key={application.id}><div><b>{application.user_name ?? "匿名ユーザー"}</b><span>{application.message || "一緒に作りたい"}</span></div><div className="invite-actions"><button className="accept-button" onClick={() => onApprove(application.id)}>承認</button><button className="decline-button" onClick={() => onReject(application.id)}>見送り</button></div></article>) : <p className="muted-copy">新しい参加申請はありません。</p>}</section>;
}

function ProposalCard({ proposal, replies, showReplies, isOwner, onToggleReplies, onAdopt }: { proposal: Proposal; replies: ProposalReply[]; showReplies: boolean; isOwner: boolean; onToggleReplies: () => void; onAdopt: () => void }) {
  const hasReplies = showReplies && replies.length > 0;
  return <>
    <article className={`reply-card ${hasReplies ? "reply-card-has-replies" : ""}`.trim()}><Avatar name={proposal.author_name} size="small"/><div className="reply-body"><div className="reply-author"><span className="reply-author-identity"><b>{proposal.author_name}</b></span><span className="reply-time">{relativeTime(proposal.created_at)}</span></div><button className="reply-message" onClick={onToggleReplies}>{proposal.body}</button><div className="proposal-actions"><button className="reply-action" onClick={onToggleReplies}><Icon name="chat" size={14}/>返信{showReplies ? "を閉じる" : ""}</button>{isOwner && <button className="reply-action" onClick={onAdopt}>{proposal.adopted_at ? "採用済み" : "採用する"}</button>}</div></div></article>
    {showReplies && replies.map(reply => <article className="reply-card reply-card-nested" key={reply.id}><Avatar name={reply.author_name} size="small"/><div className="reply-body"><div className="reply-author"><span className="reply-author-identity"><b>{reply.author_name}</b></span><span className="reply-time">{relativeTime(reply.created_at)}</span></div><p className="reply-message">{reply.body}</p></div></article>)}
  </>;
}

function InviteCard({ name, project, message, onRespond, onOpen }: { name: string; project: string; message: string; onRespond: (accept: boolean) => void; onOpen: () => void }) {
  return <div className="invite-card"><button className="invite-main" onClick={onOpen}><span className="notification-type-icon"><Icon name="addUser" size={18}/></span><span><b>{name}</b><small>{project} から招待</small><em>「{message || "一緒に作りたい"}」</em></span></button><div className="invite-actions"><button className="accept-button" onClick={() => onRespond(true)}>承認</button><button className="decline-button" onClick={() => onRespond(false)}>辞退</button></div></div>;
}

function IncomingMessage({ name, message, time }: { name: string; message: string; time: string }) {
  return <div className="incoming-message"><Avatar name={name} size="small"/><div className="bubble-column"><span className="message-name">{name}</span><div className="chat-bubble incoming-bubble">{message}</div><time>{time}</time></div></div>;
}

function OutgoingMessage({ message, time }: { message: string; time: string }) {
  return <div className="outgoing-message"><div className="bubble-column"><div className="chat-bubble outgoing-bubble">{message}</div><time>{time}</time></div></div>;
}
