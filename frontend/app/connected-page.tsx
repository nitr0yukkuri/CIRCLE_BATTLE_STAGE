"use client";

import { FormEvent, useCallback, useEffect, useId, useRef, useState } from "react";
import { ArrowLeft, Bell, Bookmark, Check, ChevronDown, ChevronRight, Heart, Home, Megaphone, MessageCircle, Plus, RefreshCw, Reply, Search, Send, Sparkles, Upload, UserRound, UserRoundPlus, UsersRound, X } from "lucide-react";
import { useInfiniteQuery, useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, sparkApi } from "@/lib/api";
import type { Idea, Notification, Proposal, ProposalReply, Team } from "@/lib/contracts";
import { bookmarksQuery, ideaDetailQuery, ideaFeedQuery, myIdeasQuery, proposalRepliesQuery, proposalsQuery as proposalsByIdeaQuery } from "@/lib/queries/ideas";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";


type AppPage = "home" | "search" | "post" | "notifications" | "groups" | "account" | "detail" | "talk" | "summary" | "userProfile" | "myIdeas" | "saved" | "applications" | "login";
const skillOptions = ["フロントエンド", "バックエンド", "インフラ"];
const tagOptions = ["IoT", "ゲーム", "Web", "AI", "Unity", "デザイン"];

const anonymousAvatarPalette = ["#4F46E5", "#0F766E", "#BE185D", "#B45309", "#7C3AED", "#047857", "#0369A1", "#A21CAF"];
const iconComponents = {
  home: Home, search: Search, plus: Plus, group: UsersRound, bell: Bell, reply: Reply, addUser: UserRoundPlus, back: ArrowLeft,
  send: Send, chat: MessageCircle, bookmark: Bookmark, heart: Heart, upload: Upload, spark: Sparkles, close: X, check: Check,
  chevronDown: ChevronDown, chevronRight: ChevronRight, refresh: RefreshCw, megaphone: Megaphone,
} as const;
type IconName = keyof typeof iconComponents;

function paletteIndex(value: string) {
  const hash = [...value].reduce((total, char) => (Math.imul(total, 31) + char.charCodeAt(0)) | 0, 0);
  return (hash >>> 0) % anonymousAvatarPalette.length;
}

function randomAvatarColor() {
  return anonymousAvatarPalette[Math.floor(Math.random() * anonymousAvatarPalette.length)];
}

function displaySkill(skill?: string) {
  if (skill === "フロントエンド") return "フロント";
  if (skill === "バックエンド") return "バック";
  return skill;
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

function Avatar({ color, label, size = "medium" }: { color?: string; label?: string; size?: "small" | "medium" | "large" }) {
  return <span className={`avatar avatar-${size}`} style={color ? { backgroundColor: color, color: "#fff" } : undefined}>
    {label || <UserRound className="avatar-person" aria-hidden="true" strokeWidth={2.1}/>}
  </span>;
}

function RandomAnonymousAvatar({ size = "medium" }: { size?: "small" | "medium" | "large" }) {
  const instanceId = useId();
  const [color, setColor] = useState(() => anonymousAvatarPalette[paletteIndex(instanceId)]);
  useEffect(() => setColor(randomAvatarColor()), []);
  return <Avatar color={color} size={size}/>;
}

function IdeaImageGallery({ idea }: { idea: Idea }) {
  const imageUrls = useQuery({
    queryKey: ["ideas", idea.id, "signed-images"],
    queryFn: async () => {
      const urls = await Promise.all(idea.image_positions.map((position) => sparkApi.ideaImageUrl(idea.id, position).catch(() => null)));
      return urls.filter((image): image is NonNullable<typeof image> => Boolean(image));
    },
    enabled: idea.image_positions.length > 0,
    staleTime: 50 * 60 * 1000,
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

function FeedCard({ idea, onOpen, onDirectReply, onLike, onSave, currentUserId, ownSkill }: {
  idea: Idea; onOpen: () => void; onDirectReply: () => void; onLike: () => void; onSave: () => void;
  currentUserId?: string; ownSkill?: string;
}) {
  const own = Boolean(currentUserId && currentUserId === idea.author_public_id);
  const skill = own ? ownSkill : idea.author_skills?.[0];
  const statusLabel = idea.status === "recruiting" ? "募集中" : idea.status === "draft" ? "下書き" : idea.status === "archived" ? "アーカイブ" : "募集終了";
  return <article className="idea-card" tabIndex={0} aria-label={`${idea.title} の詳細を開く`} onClick={onOpen} onKeyDown={event => { if (event.target === event.currentTarget && (event.key === "Enter" || event.key === " ")) { event.preventDefault(); onOpen(); } }}>
    <div className="idea-meta"><RandomAnonymousAvatar size="small"/><span className="anonymous-name author-identity"><span>{own ? "自分" : "匿名ユーザー"}</span>{skill && <span className="author-role">{displaySkill(skill)}</span>}</span><span className="idea-time">{relativeTime(idea.created_at)}</span><span className={`status-badge ${idea.status !== "recruiting" ? "status-closed" : ""}`}>{statusLabel}</span></div>
    <button className="card-title-button" onClick={event => { event.stopPropagation(); onOpen(); }}><h2>{idea.title}</h2></button>
    <p className="idea-description">{idea.description}</p>
    <IdeaImageGallery idea={idea}/>
    <div className="tag-row">{idea.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>
    <div className="idea-actions">
      <button className="metric-button" onClick={event => { event.stopPropagation(); onDirectReply(); }} aria-label="アイデアに返信"><Icon name="chat" size={15}/>{idea.proposals}</button>
      <button className={`metric-button ${idea.is_liked ? "liked" : ""}`} onClick={event => { event.stopPropagation(); onLike(); }} aria-label="いいね" aria-pressed={idea.is_liked}><Icon name="heart" size={17} filled={idea.is_liked}/>{idea.likes}</button>
      <button className={`metric-button ${idea.is_bookmarked ? "saved" : ""}`} onClick={event => { event.stopPropagation(); onSave(); }} aria-label="保存" aria-pressed={idea.is_bookmarked}><Icon name="bookmark" size={16} filled={idea.is_bookmarked}/>{idea.is_bookmarked ? "保存済み" : "保存"}</button>
    </div>
  </article>;
}

function EmptyState({ title, detail }: { title: string; detail: string }) {
  return <div className="empty-state"><span><Icon name="search" size={32}/></span><b>{title}</b><p>{detail}</p></div>;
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
  const [focusReply, setFocusReply] = useState(false);
  const [homeTab, setHomeTab] = useState("おすすめ");
  const [query, setQuery] = useState("");
  const [groupQuery, setGroupQuery] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [draftTags, setDraftTags] = useState<string[]>([]);
  const [selectedImages, setSelectedImages] = useState<File[]>([]);
  const [savedDraftId, setSavedDraftId] = useState("");
  const [reply, setReply] = useState("");
  const [replyingTo, setReplyingTo] = useState("");
  const [replyMention, setReplyMention] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [showTeamMembers, setShowTeamMembers] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const replyInputRef = useRef<HTMLInputElement>(null);
  const savedDraftIdRef = useRef("");
  const teamMembersToggleRef = useRef<HTMLButtonElement>(null);
  const teamMembersPopoverRef = useRef<HTMLDivElement>(null);

  const notify = (message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2800);
  };

  const readRoute = () => {
    const url = new URL(window.location.href);
    const screen = url.searchParams.get("screen") as AppPage | null;
    setReplyingTo("");
    setReply("");
    setShowTeamMembers(false);
    const valid: AppPage[] = ["home", "search", "post", "notifications", "groups", "account", "detail", "talk", "summary", "userProfile", "myIdeas", "saved", "applications", "login"];
    setPage(screen && valid.includes(screen) ? screen : "home");
    setSelectedIdeaId(url.searchParams.get("idea") ?? "");
    setSelectedTeamId(url.searchParams.get("team") ?? "");
    setSelectedProfileId(url.searchParams.get("user") ?? "");
  };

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
    if (authReady && page === "post" && !isAuthenticated) navigate("login");
  }, [authReady, isAuthenticated, page]);

  function navigate(next: AppPage, params: { idea?: string; team?: string; user?: string } = {}, replace = false) {
    setPage(next);
    setShowTeamMembers(false);
    setReplyingTo("");
    setReply("");
    setFocusReply(false);
    setSelectedIdeaId(params.idea ?? "");
    setSelectedTeamId(params.team ?? "");
    setSelectedProfileId(params.user ?? "");
    setToast("");
    const url = new URL(window.location.href);
    url.search = "";
    if (next !== "home") url.searchParams.set("screen", next);
    for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, value);
    if (replace) window.history.replaceState(window.history.state, "", url.pathname + url.search);
    else window.history.pushState({ wakuCanGoBack: true }, "", url.pathname + url.search);
  }

  function goBack(fallback: AppPage) {
    if (window.history.state?.wakuCanGoBack) window.history.back();
    else navigate(fallback, {}, true);
  }

  const focusReplyInput = useCallback((input: HTMLInputElement | null) => {
    replyInputRef.current = input;
    if (input && focusReply) {
      input.focus();
      setFocusReply(false);
    }
  }, [focusReply]);

  useEffect(() => {
    if (!showTeamMembers) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node &&
          !teamMembersToggleRef.current?.contains(target) &&
          !teamMembersPopoverRef.current?.contains(target)) setShowTeamMembers(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [showTeamMembers]);

  const toggleTag = (tag: string) => setSelectedTags(current => current.includes(tag) ? current.filter(value => value !== tag) : [...current, tag]);
  const feedQuery = useQuery(ideaFeedQuery(homeTab === "新着" ? "new" : "recommended"));
  const searchTerm = query.trim();
  const hasSearchCriteria = Boolean(searchTerm || selectedTags.length);
  const searchState = useInfiniteQuery({
    queryKey: ["ideas", "search-pages", searchTerm],
    queryFn: ({ pageParam }) => searchTerm ? sparkApi.searchIdeas(searchTerm, pageParam) : sparkApi.tagFeed(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: lastPage => lastPage.next_cursor,
    enabled: page === "search" && hasSearchCriteria,
  });
  const detailQuery = useQuery(ideaDetailQuery(selectedIdeaId));
  const proposals = useQuery(proposalsByIdeaQuery(selectedIdeaId));
  const proposalItems = [...(proposals.data ?? [])].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  const threadQueries = useQueries({
    queries: proposalItems.map(proposal => proposalRepliesQuery(proposal.id)),
  });
  const myIdeas = useQuery({ ...myIdeasQuery(), enabled: isAuthenticated && authReady });
  const savedIdeas = useQuery({ ...bookmarksQuery(), enabled: isAuthenticated && authReady });
  const me = useQuery({ queryKey: ["me"], queryFn: sparkApi.me, enabled: isAuthenticated && authReady });
  const skills = useQuery({ queryKey: ["me", "skills"], queryFn: sparkApi.mySkills, enabled: isAuthenticated && authReady });
  const ownSkill = isAuthenticated ? skills.data?.find(item => skillOptions.includes(item.name))?.name : undefined;
  const skillMutation = useMutation({
    mutationFn: (skill: string) => {
      const current = skills.data ?? [];
      return sparkApi.setSkills([
        ...current.filter(item => !skillOptions.includes(item.name)),
        { name: skill, level: current.find(item => item.name === skill)?.level ?? 1 },
      ].map(({ name, level }) => ({ name, level })));
    },
    onSuccess: updated => queryClient.setQueryData(["me", "skills"], updated),
    onError: error => notify(errorMessage(error)),
  });
  const teams = useQuery({ queryKey: ["teams", "mine"], queryFn: sparkApi.teams, enabled: isAuthenticated && authReady });
  const teamDetail = useQuery({ queryKey: ["teams", selectedTeamId], queryFn: () => sparkApi.team(selectedTeamId), enabled: isAuthenticated && Boolean(selectedTeamId) });
  const teamMessages = useQuery({ queryKey: ["teams", selectedTeamId, "messages"], queryFn: () => sparkApi.teamMessages(selectedTeamId), enabled: isAuthenticated && page === "talk" && Boolean(selectedTeamId), refetchInterval: 10_000 });
  const notifications = useQuery({
    queryKey: ["notifications"], queryFn: sparkApi.notifications,
    enabled: isAuthenticated && page === "notifications", refetchInterval: 10_000,
  });
  const invitations = useQuery({ queryKey: ["invitations"], queryFn: sparkApi.invitations, enabled: isAuthenticated && page === "notifications" });
  const publicProfile = useQuery({ queryKey: ["users", selectedProfileId], queryFn: () => sparkApi.publicProfile(selectedProfileId), enabled: Boolean(selectedProfileId) && page === "userProfile" });
  const applications = useQuery({ queryKey: ["applications", "mine"], queryFn: sparkApi.myApplications, enabled: isAuthenticated && authReady });
  const ideaApplications = useQuery({ queryKey: ["ideas", selectedIdeaId, "applications"], queryFn: () => sparkApi.ideaApplications(selectedIdeaId), enabled: isAuthenticated && page === "detail" && Boolean(detailQuery.data && me.data?.public_id === detailQuery.data.author_public_id) });

  const invalidateApplications = () => queryClient.invalidateQueries({ queryKey: ["ideas"], predicate: query => query.queryKey[2] === "applications" });
  const invalidateIdeas = () => queryClient.invalidateQueries({ queryKey: ["ideas"] });
  const likeMutation = useMutation({ mutationFn: ({ idea, active }: { idea: Idea; active: boolean }) => sparkApi.likeIdea(idea.id, active), onSuccess: invalidateIdeas, onError: error => notify(errorMessage(error)) });
  const saveMutation = useMutation({ mutationFn: ({ idea, active }: { idea: Idea; active: boolean }) => sparkApi.bookmarkIdea(idea.id, active), onSuccess: invalidateIdeas, onError: error => notify(errorMessage(error)) });
  const createIdeaMutation = useMutation({
    mutationFn: async (publish: boolean) => {
      const input = { title: title.trim(), description: description.trim(), tags: draftTags };
      const draft = savedDraftIdRef.current
        ? await sparkApi.updateIdeaDraft(savedDraftIdRef.current, input)
        : await sparkApi.createIdea({ ...input, status: "draft", max_members: 4 });
      savedDraftIdRef.current = draft.id;
      setSavedDraftId(draft.id);
      for (const file of selectedImages) {
        await sparkApi.uploadIdeaImage(draft.id, file);
        setSelectedImages(files => files.filter(item => item !== file));
      }
      return publish ? sparkApi.publishIdea(draft.id) : draft;
    },
    onSuccess: async (idea, publish) => {
      await invalidateIdeas();
      if (!publish) { notify("下書きを保存しました"); return; }
      savedDraftIdRef.current = "";
      setSavedDraftId("");
      setTitle("");
      setDescription("");
      setDraftTags([]);
      setSelectedImages([]);
      setHomeTab("新着");
      navigate("detail", { idea: idea.id });
      notify("アイデアを投稿しました");
    },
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
    onSuccess: async team => { await Promise.all([invalidateApplications(), queryClient.invalidateQueries({ queryKey: ["teams"] }), invalidateIdeas()]); notify("参加申請を承認しました"); navigate("talk", { team: team.id }); },
    onError: error => notify(errorMessage(error)),
  });
  const rejectApplicationMutation = useMutation({
    mutationFn: (applicationId: string) => sparkApi.rejectApplication(applicationId),
    onSuccess: invalidateApplications,
    onError: error => notify(errorMessage(error)),
  });
  const proposalMutation = useMutation({
    mutationFn: ({ ideaId, body, proposalId }: { ideaId: string; body: string; proposalId: string }) => proposalId ? sparkApi.createProposalReply(proposalId, body) : sparkApi.createProposal(ideaId, body),
    onSuccess: async (_result, { proposalId }) => {
      setReply("");
      setReplyingTo("");
      setReplyMention("");
      await Promise.all([
        invalidateIdeas(),
        ...(proposalId ? [queryClient.invalidateQueries({ queryKey: proposalRepliesQuery(proposalId).queryKey })] : []),
      ]);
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
  const summaryMutation = useMutation({
    mutationFn: ({ teamId, title }: { teamId: string; title: string }) => sparkApi.summarizeTeam(teamId, title),
  });
  const summaryConsentMutation = useMutation({
    mutationFn: ({ teamId, consent }: { teamId: string; consent: boolean }) => sparkApi.setTeamSummaryConsent(teamId, consent),
    onSuccess: (_result, { consent }) => notify(consent ? "AIによるまとめに同意しました" : "同意を取り消しました"),
    onError: error => notify(errorMessage(error)),
  });
  const invitationMutation = useMutation({
    mutationFn: ({ id, accept }: { id: string; accept: boolean }) => sparkApi.respondToInvitation(id, accept),
    onSuccess: (team, variables) => { void queryClient.invalidateQueries({ queryKey: ["invitations"] }); void queryClient.invalidateQueries({ queryKey: ["teams"] }); if (variables.accept) { navigate("talk", { team: team.id }); notify("招待を承認しました"); } else notify("招待を辞退しました"); },
    onError: error => notify(errorMessage(error)),
  });
  const notificationReadMutation = useMutation({
    mutationFn: (id: string) => sparkApi.markNotificationRead(id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["notifications"] }),
    onError: error => notify(errorMessage(error)),
  });

  async function signInWithMicrosoft() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setAuthError("ログイン設定がありません。"); return; }
    setAuthError(""); setAuthPending(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "azure",
        options: { scopes: "email", redirectTo: `${window.location.origin}/auth/callback` },
      });
      if (!error) return;
      setAuthError("ログインを開始できませんでした。もう一度お試しください。");
    } catch {
      setAuthError("ログインを開始できませんでした。通信状況を確認してください。");
    }
    setAuthPending(false);
  }

  async function signOut() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) return;
    setAuthPending(true);
    const { error } = await supabase.auth.signOut({ scope: "local" });
    setAuthPending(false);
    if (error) { notify("ログアウトできませんでした"); return; }
    queryClient.clear();
    savedDraftIdRef.current = "";
    setSavedDraftId("");
    setTitle("");
    setDescription("");
    setDraftTags([]);
    setSelectedImages([]);
    setIsAuthenticated(false);
    navigate("home");
  }

  function submitIdea(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    saveIdea(true);
  }
  function saveIdea(publish: boolean) {
    if (!title.trim() || !description.trim()) { notify("タイトルと説明を入力してください"); return; }
    if (!isAuthenticated) { navigate("login"); return; }
    if (!createIdeaMutation.isPending) createIdeaMutation.mutate(publish);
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
  function startReply(proposalId = "", mentionName = "") {
    if (authReady && !isAuthenticated) { navigate("login"); return; }
    setReplyingTo(proposalId);
    setReplyMention(mentionName);
    setReply("");
    if (replyInputRef.current) replyInputRef.current.focus();
    else setFocusReply(true);
  }
  function handleReplyKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!replyingTo || event.key !== "Backspace") return;
    const input = event.currentTarget;
    if ((input.selectionStart ?? 0) !== 0 || (input.selectionEnd ?? 0) !== 0) return;
    event.preventDefault();
    setReplyingTo("");
    setReplyMention("");
  }
  function submitMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chatInput.trim() || !selectedTeamId) return;
    messageMutation.mutate(chatInput.trim());
  }
  function openIdea(idea: Idea) { openIdeaById(idea.id); }
  function openIdeaById(ideaId: string) { navigate("detail", { idea: ideaId }); }
  function openIdeaForReply(idea: Idea) {
    if (authReady && !isAuthenticated) { navigate("login"); return; }
    openIdea(idea);
    setFocusReply(true);
  }
  function openTeam(teamId: string) { setShowTeamMembers(false); navigate("talk", { team: teamId }); }
  function handleLike(idea: Idea) { if (!isAuthenticated) { navigate("login"); return; } likeMutation.mutate({ idea, active: !idea.is_liked }); }
  function handleSave(idea: Idea) { if (!isAuthenticated) { navigate("login"); return; } saveMutation.mutate({ idea, active: !idea.is_bookmarked }); }
  function handleJoin(ideaId: string) {
    if (!isAuthenticated) { navigate("login"); return; }
    const pending = applications.data?.find(application => application.idea_id === ideaId && application.status === "pending");
    if (pending) withdrawApplicationMutation.mutate(pending.id);
    else applyMutation.mutate(ideaId);
  }

  const notMine = (idea: Idea) => !me.data?.public_id || idea.author_public_id !== me.data.public_id;
  const homeIdeas = (feedQuery.data?.items ?? []).filter(notMine);
  const searchResults = (searchState.data?.pages.flatMap(result => result.items) ?? [])
    .filter(idea => notMine(idea) && selectedTags.every(tag => idea.tags.includes(tag)));
  const activeIdea = detailQuery.data;
  const replyTarget = proposalItems.find(item => item.id === replyingTo);
  const replyColors = new Map<string, string>();
  const threadOffset = paletteIndex(selectedIdeaId);
  // Reply aliases are unique per profile, but colors are assigned inside this idea thread only.
  function addReplyColor(name: string) {
    if (!replyColors.has(name)) {
      replyColors.set(name, anonymousAvatarPalette[(threadOffset + replyColors.size) % anonymousAvatarPalette.length]);
    }
  }
  proposalItems.forEach((proposal, index) => {
    addReplyColor(proposal.author_name);
    threadQueries[index].data?.forEach(reply => addReplyColor(reply.author_name));
  });
  const ownName = isAuthenticated ? me.data?.anonymous_name : undefined;
  if (ownName) addReplyColor(ownName);
  const activeApplication = applications.data?.find(application => application.idea_id === activeIdea?.id && ["pending", "approved"].includes(application.status));
  const renderFeed = (ideas: Idea[], className = "") => <div className={`feed-list ${className}`}>
    {ideas.map(idea => <FeedCard key={idea.id} idea={idea} onOpen={() => openIdea(idea)} onDirectReply={() => openIdeaForReply(idea)}
      onLike={() => handleLike(idea)} onSave={() => handleSave(idea)} currentUserId={me.data?.public_id} ownSkill={ownSkill}/>)}
  </div>;
  const teamMember = teamDetail.data?.members.find(member => member.public_id === selectedProfileId);
  const profileSkills = selectedProfileId === me.data?.public_id
    ? (ownSkill ? [ownSkill] : [])
    : publicProfile.data?.skills ?? [];
  const teamName = teamDetail.data?.idea_title ?? teams.data?.find(team => team.id === selectedTeamId)?.idea_title ?? "チーム";
  const messages = [...(teamMessages.data?.items ?? [])].reverse();
  const notificationItems = (notifications.data?.items ?? []).filter(item => item.kind !== "invitation");
  const seenApplications = new Set<string>();
  const invitationItems = (invitations.data ?? []).filter(item => item.status === "pending");
  const homeTabs = ["おすすめ", "新着"];
  const nav = <nav className="bottom-nav" aria-label="メインメニュー">{([["home", "ホーム", "home"], ["search", "検索", "search"], ["post", "投稿", "plus"], ["notifications", "通知", "bell"], ["groups", "グループ", "group"]] as [AppPage, string, string][]).map(([target, label, icon]) => <button key={target} className={`nav-item nav-item-${target} ${page === target ? "nav-active" : ""}`} onClick={() => navigate(target)} aria-label={label} aria-current={page === target ? "page" : undefined}><span className="nav-icon-wrap"><Icon name={icon} size={21} strokeWidth={page === target ? (["search", "post"].includes(target) ? 2.8 : 2.5) : 1.8}/></span><span className="nav-label">{label}</span></button>)}</nav>;
  const isTeamScreen = page === "talk" || page === "summary";
  const bottomHidden = isTeamScreen || ["detail", "account", "myIdeas", "saved", "applications", "userProfile"].includes(page);

  if (page === "login") return <main className="viewport"><section className="app-shell login-shell"><div className="login-content"><div className="login-brand"><h1>Waku</h1><p className="eyebrow">ECC_IoT部内用アイデアSNS</p></div><p className="login-copy">学校のメールアドレスでログインしてください</p><button className="primary-button microsoft-button" disabled={authPending} onClick={signInWithMicrosoft}><span className="microsoft-mark"><i/><i/><i/><i/></span>{authPending ? "接続中…" : "Microsoftアカウントでログイン"}</button>{authError && <p className="auth-error" role="alert">{authError}</p>}<button className="text-link" onClick={() => navigate("home")}>ログインせずにデモを見る</button></div></section></main>;

  const pageTitle = page === "home" ? "ホーム" : page === "search" ? "検索" : page === "post" ? "アイデアを投稿" : page === "notifications" ? "通知" : page === "groups" ? "グループ" : page === "account" ? "アカウント" : page === "detail" ? "詳細" : isTeamScreen ? teamName : page === "userProfile" ? "ユーザー" : page === "myIdeas" ? "自分の投稿" : page === "applications" ? "参加申請" : "保存した投稿";

  return <main className="viewport"><section className="app-shell">
    {isTeamScreen ? <header className="topbar team-topbar talk-topbar">
      <button className="icon-button back-button" aria-label="戻る" onClick={() => goBack("groups")}><Icon name="back"/></button>
      <span className="team-mark">{teamName.slice(0, 1)}</span>
      <div className="team-heading"><b>{teamName}</b>
        <button ref={teamMembersToggleRef} className="team-members-toggle" aria-expanded={showTeamMembers} onClick={() => setShowTeamMembers(value => !value)}>チームメンバー {teamDetail.data?.members.length ?? "…"}人</button>
      </div>
    </header> : <Header title={pageTitle}
      onBack={["myIdeas", "saved", "applications"].includes(page) ? () => goBack("account") : ["detail", "account", "userProfile"].includes(page) ? () => goBack("home") : undefined}
      onProfile={["home", "search", "notifications", "groups"].includes(page) ? () => navigate("account") : undefined}
      right={page === "post" ? <button className="draft-button" disabled={createIdeaMutation.isPending} onClick={() => saveIdea(false)}>下書き</button> : undefined}/>}
    {isTeamScreen && showTeamMembers && <div ref={teamMembersPopoverRef} className="team-members-popover" aria-label="現在のチームメンバー">
      {(teamDetail.data?.members ?? []).map(member => {
        const name = member.full_name || member.anonymous_name;
        return <button className="team-member" key={member.public_id} onClick={() => navigate("userProfile", { user: member.public_id, team: selectedTeamId })}>
          <Avatar label={name.slice(0, 1)}/><span>{name}</span>
        </button>;
      })}
    </div>}
    {isTeamScreen && <Tabs items={["トーク", "まとめ"]} selected={page === "talk" ? "トーク" : "まとめ"}
      onSelect={value => navigate(value === "トーク" ? "talk" : "summary", { team: selectedTeamId }, true)}/>}
    <div className={`screen-scroll ${isTeamScreen ? "scroll-chat" : ""} ${page === "summary" ? "scroll-summary" : ""} ${page === "detail" ? "scroll-detail" : ""} ${["account", "myIdeas", "saved", "applications"].includes(page) ? "scroll-account" : ""} ${page === "userProfile" ? "scroll-profile" : ""}`} key={page}>
      {page === "home" && <>
        <Tabs className="home-tabs" items={homeTabs} selected={homeTab} onSelect={setHomeTab}/>
        {feedQuery.isPending ? <p className="loading-state">アイデアを読み込んでいます…</p>
          : feedQuery.error ? <EmptyState title="読み込みに失敗しました" detail={errorMessage(feedQuery.error)}/>
          : homeIdeas.length ? renderFeed(homeIdeas)
          : <EmptyState title="まだアイデアがありません" detail="最初のアイデアを投稿して、仲間を集めましょう。"/>}
      </>}

      {page === "search" && <>
        <div className="search-box"><Icon name="search" size={19}/><input value={query} onChange={event => setQuery(event.target.value)} placeholder="アイデアを検索" aria-label="アイデアを検索"/>
          {query && <button className="clear-button" onClick={() => setQuery("")} aria-label="検索をクリア"><Icon name="close" size={16}/></button>}
        </div>
        <div className="chips-row">{tagOptions.map(tag => <button key={tag} className={`filter-chip ${selectedTags.includes(tag) ? "chip-selected" : ""}`}
          aria-pressed={selectedTags.includes(tag)} onClick={() => toggleTag(tag)}>{tag}</button>)}</div>
        {hasSearchCriteria && (searchState.isPending ? <p className="loading-state">検索しています…</p>
          : searchState.isLoadingError ? <EmptyState title="検索に失敗しました" detail={errorMessage(searchState.error)}/> : <>
            <div className="result-row"><span>検索結果 <b>{searchResults.length}</b>件</span><button onClick={() => notify("おすすめ順で表示中")}>おすすめ順 <Icon name="chevronDown" size={14}/></button></div>
            {searchResults.length > 0 && renderFeed(searchResults, "search-results")}
            {!searchResults.length && !searchState.hasNextPage && <EmptyState title="アイデアが見つかりません" detail="検索語やタグを変えてみてください。"/>}
            {searchState.isFetchNextPageError && <p className="auth-error" role="alert">{errorMessage(searchState.error)}</p>}
            {searchState.hasNextPage && <button className="text-link search-more" disabled={searchState.isFetching}
              onClick={() => void searchState.fetchNextPage()}>{searchState.isFetchingNextPage ? "読み込んでいます…" : "検索結果をさらに表示"}</button>}
          </>)}
      </>}

      {page === "post" && <form className="post-form" onSubmit={submitIdea}>
        <label className="field-label" htmlFor="idea-title">タイトル <b>*</b></label>
        <input id="idea-title" className="text-input" value={title} onChange={event => setTitle(event.target.value)} placeholder="アイデア名" maxLength={80} required/>
        <div className="label-row"><label className="field-label" htmlFor="idea-description">説明 <b>*</b></label><span>{description.length}/500</span></div>
        <textarea id="idea-description" className="text-input text-area" value={description} onChange={event => setDescription(event.target.value)} placeholder="アイデア概要、募集する役割等" maxLength={500} required/>
        <button className="upload-panel" type="button" disabled={createIdeaMutation.isPending} onClick={() => fileRef.current?.click()}>
          <span className="upload-icon"><Icon name="upload" size={19}/></span>
          <span><b>{selectedImages.length ? `${selectedImages.length}枚の画像を選択中` : "画像を追加"}</b><small>複数可・任意</small></span>
          <span className="upload-plus"><Icon name="plus" size={20}/></span>
        </button>
        <input ref={fileRef} className="visually-hidden" type="file" accept="image/jpeg,image/png,image/webp" multiple
          onChange={event => { selectImages(event.target.files); event.target.value = ""; }}/>
        {selectedImages.length > 0 && <div className="selected-image-list">{selectedImages.map((file, index) => <div key={index}>
          <span>{file.name}</span><button type="button" disabled={createIdeaMutation.isPending} aria-label={`${file.name}を削除`}
            onClick={() => setSelectedImages(current => current.filter((_, itemIndex) => itemIndex !== index))}><Icon name="close" size={14}/></button>
        </div>)}</div>}
        {savedDraftId && createIdeaMutation.isError && <p className="auth-error" role="alert">下書きは保存されています。投稿を再試行できます。</p>}
        <label className="field-label tag-label">ジャンル・技術（任意）</label>
        <div className="chips-row tag-picker">{tagOptions.map(tag => <button type="button" key={tag} className={`filter-chip ${draftTags.includes(tag) ? "chip-selected" : ""}`}
          onClick={() => setDraftTags(current => current.includes(tag) ? current.filter(value => value !== tag) : [...current, tag])}>{tag}</button>)}</div>
        <button className="primary-button publish-button" disabled={createIdeaMutation.isPending} type="submit">
          {createIdeaMutation.isPending && createIdeaMutation.variables ? "投稿中…" : "アイデアを投稿する"}
        </button>
      </form>}

      {page === "notifications" && <div className="notification-list">
        {!isAuthenticated && <EmptyState title="通知を見るにはログインしてください" detail="参加申請やチーム招待がここに届きます。"/>}
        {isAuthenticated && invitationItems.map(invitation => <InviteCard key={invitation.id}
          title={invitation.idea_title + "から招待"} message={invitation.message} pending={invitationMutation.isPending}
          onRespond={accept => invitationMutation.mutate({ id: invitation.id, accept })}/>)}
        {isAuthenticated && notificationItems.map(item => {
          const open = () => {
            if (!item.read_at) notificationReadMutation.mutate(item.id);
            if (item.reference_type === "idea" && item.reference_id) openIdeaById(item.reference_id);
            if (item.reference_type === "team" && item.reference_id) openTeam(item.reference_id);
          };
          if (item.kind === "application" && item.reference_type === "idea" && item.reference_id) {
            if (seenApplications.has(item.reference_id)) return null;
            seenApplications.add(item.reference_id);
            return <ApplicationNotification key={item.id} item={item} ideaId={item.reference_id} onOpen={open}
              pending={approveApplicationMutation.isPending || rejectApplicationMutation.isPending}
              onRespond={(id, accept) => {
                if (!item.read_at) notificationReadMutation.mutate(item.id);
                if (accept) approveApplicationMutation.mutate(id);
                else rejectApplicationMutation.mutate(id);
              }}/>;
          }
          return <NotificationRow key={item.id} item={item} onOpen={open}/>;
        })}
        {isAuthenticated && notifications.isLoadingError &&
          <EmptyState title="通知を読み込めませんでした" detail={errorMessage(notifications.error)}/>}
        {isAuthenticated && invitations.isSuccess && notifications.isSuccess && !invitationItems.length && !notificationItems.length &&
          <EmptyState title="通知はありません" detail="新しい参加申請やチームの動きがここに表示されます。"/>}
      </div>}

      {page === "groups" && <><div className="search-box group-search"><Icon name="search" size={19}/><input value={groupQuery} onChange={event => setGroupQuery(event.target.value)} placeholder="グループを検索" aria-label="グループを検索"/></div>{!isAuthenticated && <EmptyState title="グループを見るにはログインしてください" detail="参加したチームのトークがここに表示されます。"/>}{(teams.data ?? []).filter(team => team.idea_title.toLowerCase().includes(groupQuery.toLowerCase())).map(team => <GroupRow key={team.id} team={team} onOpen={() => openTeam(team.id)}/>)}{isAuthenticated && teams.isFetched && !teams.data?.length && <EmptyState title="参加中のチームはありません" detail="アイデアの「一緒に作りたい」から参加申請できます。"/>}</>}

      {page === "account" && <><div className="account-profile"><div className="account-avatar">匿</div><div><h2>{me.data?.anonymous_name ?? "匿名ユーザー"}</h2><p>{!authReady ? "ログイン状態を確認しています" : isAuthenticated ? "Microsoft アカウントでログイン中" : "アカウント情報はログイン後に表示されます"}</p></div></div>
        <div className="skill-section"><h2>得意分野</h2>{skillOptions.map(skill => <label className="skill-option" key={skill}>
          <input type="radio" name="skill" value={skill} checked={ownSkill === skill}
            disabled={!isAuthenticated || !skills.isSuccess || skillMutation.isPending} onChange={() => skillMutation.mutate(skill)}/>
          <span>{skill}</span>
        </label>)}</div>
        <div className="account-links"><button className="account-link" onClick={() => navigate("myIdeas")}><span>自分の投稿</span><Icon name="chevronRight" size={18}/></button><button className="account-link" onClick={() => navigate("saved")}><span>保存した投稿</span><Icon name="chevronRight" size={18}/></button><button className="account-link" onClick={() => navigate("applications")}><span>参加申請</span><Icon name="chevronRight" size={18}/></button></div><button className="logout-button" disabled={!authReady || authPending} onClick={() => isAuthenticated ? void signOut() : navigate("login")}>{isAuthenticated ? "ログアウト" : "ログイン"}</button></>}

      {page === "myIdeas" && (isAuthenticated ? ( myIdeas.isPending ? <p className="loading-state">アイデアを読み込んでいます…</p>
        : myIdeas.error ? <EmptyState title="読み込みに失敗しました" detail={errorMessage(myIdeas.error)}/>
        : myIdeas.data?.items.length ? renderFeed(myIdeas.data.items, "collection-feed") : <EmptyState title="まだ投稿がありません" detail=""/>) : <EmptyState title="自分のアイデアを見るにはログインしてください" detail="ログイン後に投稿したアイデアを確認できます。"/>)}
      {page === "saved" && (isAuthenticated ? ( savedIdeas.isPending ? <p className="loading-state">アイデアを読み込んでいます…</p>
        : savedIdeas.error ? <EmptyState title="読み込みに失敗しました" detail={errorMessage(savedIdeas.error)}/>
        : savedIdeas.data?.items.length ? renderFeed(savedIdeas.data.items, "collection-feed") : <EmptyState title="保存した投稿はありません" detail=""/>) : <EmptyState title="保存したアイデアを見るにはログインしてください" detail="ログイン後に保存機能を利用できます。"/>)}
      {page === "applications" && (isAuthenticated ? <ApplicationCollection loading={applications.isPending} applications={applications.data ?? []} onOpen={openIdeaById} onWithdraw={id => withdrawApplicationMutation.mutate(id)}/> : <EmptyState title="参加申請を見るにはログインしてください" detail="ログイン後に申請の確認や取り消しができます。"/>)}

      {page === "detail" && (detailQuery.isPending ? <p className="loading-state">アイデアを読み込んでいます…</p>
        : activeIdea ? <>
          <IdeaDetailView idea={activeIdea} replyCount={proposals.data?.length ?? activeIdea.proposals}
            isOwner={me.data?.public_id === activeIdea.author_public_id} ownSkill={ownSkill}
            onOpenAuthor={() => navigate("userProfile", { user: activeIdea.author_public_id })}
            applicationStatus={activeApplication?.status} applicationPending={applyMutation.isPending || withdrawApplicationMutation.isPending || (isAuthenticated && applications.isPending)}
            onLike={() => handleLike(activeIdea)} onSave={() => handleSave(activeIdea)} onJoin={() => handleJoin(activeIdea.id)} onDirectReply={() => startReply()}/>
          {proposals.isPending ? <p className="loading-state">返信を読み込んでいます…</p>
            : proposals.error ? <EmptyState title="返信を表示できません" detail={errorMessage(proposals.error)}/>
            : <div className="reply-list">{proposalItems.map((proposal, index) => <ProposalThread key={proposal.id}
                proposal={proposal} replies={threadQueries[index].data ?? []} replyError={threadQueries[index].error}
                colors={replyColors} ownName={ownName} ownSkill={ownSkill}
                onReply={mentionName => startReply(proposal.id, mentionName)}
                onAdopt={me.data?.public_id === activeIdea.author_public_id ? () => adoptMutation.mutate(proposal.id) : undefined}/>)}</div>}
        </> : <EmptyState title="アイデアを表示できません" detail={errorMessage(detailQuery.error)}/>)}

      {page === "detail" && activeIdea && me.data?.public_id === activeIdea.author_public_id && <OwnerApplications loading={ideaApplications.isPending} applications={ideaApplications.data ?? []} onApprove={id => approveApplicationMutation.mutate(id)} onReject={id => rejectApplicationMutation.mutate(id)}/>}

      {page === "talk" && <>{teamDetail.isPending || teamMessages.isPending ? <p className="loading-state">トークを読み込んでいます…</p> : <><aside className="conversation-context"><Icon name="megaphone" size={18} strokeWidth={1.9}/><span>このトークでアイデアを詰めてください</span></aside><div className="messages-list">{messages.map(message => message.sender_public_id === me.data?.public_id ? <OutgoingMessage key={message.id} message={message.body} time={relativeTime(message.created_at)}/> : <IncomingMessage key={message.id} name={teamDetail.data?.members.find(member => member.public_id === message.sender_public_id)?.full_name || message.sender_name} message={message.body} time={relativeTime(message.created_at)}/>)}{!messages.length && <EmptyState title="トークを始めましょう" detail="最初のメッセージを送るとチームに通知されます。"/>}</div></>}</>}

      {page === "summary" && <div className="summary-screen">
        <div className="summary-heading"><span className="summary-spark"><Icon name="spark" size={20}/></span><div><h2>アイデアのまとめ</h2><p>トークの内容を整理します</p></div></div>
        {summaryMutation.data?.fallback && summaryMutation.variables?.teamId === selectedTeamId && <p className="muted-copy">今はまとめを生成できません。</p>}
        {summaryMutation.data && !summaryMutation.data.fallback && summaryMutation.variables?.teamId === selectedTeamId && <>
          <div className="summary-card"><p className="summary-text">{summaryMutation.data.result.text}</p></div>
          {summaryMutation.data.result.suggestions.length > 0 && <div className="summary-card"><h3>次に確認すること</h3><ul>
            {summaryMutation.data.result.suggestions.map((item, index) => <li key={index}>{item}</li>)}
          </ul></div>}
        </>}
        {summaryMutation.error && summaryMutation.variables?.teamId === selectedTeamId && <p className="auth-error" role="alert">
          {summaryMutation.error instanceof ApiError && summaryMutation.error.status === 409 ? "まとめを作るには、チームメンバー全員の同意が必要です。" : errorMessage(summaryMutation.error)}
        </p>}
        {teamDetail.data && <div className="summary-card">
          <p>まとめの生成には、トークの内容をAIに送ることへの同意が必要です。</p>
          <div className="summary-consent-actions">
            <button className="text-link" disabled={summaryConsentMutation.isPending} onClick={() => summaryConsentMutation.mutate({ teamId: selectedTeamId, consent: true })}>同意する</button>
            <button className="text-link" disabled={summaryConsentMutation.isPending} onClick={() => summaryConsentMutation.mutate({ teamId: selectedTeamId, consent: false })}>同意を取り消す</button>
          </div>
        </div>}
        <button className="summary-refresh" disabled={summaryMutation.isPending || !teamDetail.data}
          onClick={() => summaryMutation.mutate({ teamId: selectedTeamId, title: teamName })}>
          <Icon name="refresh" size={14}/>{summaryMutation.isPending ? "まとめを作成中…" : "まとめを更新"}
        </button>
      </div>}

      {page === "userProfile" && (publicProfile.data || teamMember ? <div className="anonymous-profile">
        {teamMember?.full_name ? <Avatar label={teamMember.full_name.slice(0, 1)} size="large"/> : <RandomAnonymousAvatar size="large"/>}
        <div className="anonymous-profile-copy"><h1>{teamMember?.full_name || "匿名ユーザー"}</h1></div>
        {profileSkills.length > 0 && <div className="anonymous-profile-skills">
          <b>得意分野</b><div className="profile-skill-tags">{profileSkills.map(skill => <span className="tag" key={skill}>{skill}</span>)}</div>
        </div>}
      </div> : publicProfile.isPending && (!selectedTeamId || teamDetail.isPending)
        ? <p className="loading-state">プロフィールを読み込んでいます…</p>
        : <EmptyState title="プロフィールを表示できません" detail={errorMessage(publicProfile.error)}/>)}
    </div>

    {page === "detail" && activeIdea && (isAuthenticated ? <form className="reply-composer detail-composer" onSubmit={submitReply}>{ownName ? <Avatar color={replyColors.get(ownName)} size="small"/> : <RandomAnonymousAvatar size="small"/>}<div className="reply-input-wrap">{replyTarget && <span className="reply-mention">@{(replyMention || replyTarget.author_name) === ownName ? "あなた" : "匿名ユーザー"}</span>}<input ref={focusReplyInput} value={reply} onChange={event => setReply(event.target.value)} onKeyDown={handleReplyKeyDown} placeholder="返信" aria-label="アイデアに返信"/></div><button className="round-send" type="submit" disabled={proposalMutation.isPending} aria-label="返信を送る"><Icon name="send" size={16}/></button></form> : <div className="reply-composer detail-composer guest-composer"><button className="text-link" onClick={() => navigate("login")}>ログインして返信する</button></div>)}
    {page === "talk" && <form className="message-composer" onSubmit={submitMessage}><input value={chatInput} onChange={event => setChatInput(event.target.value)} placeholder="メッセージを入力" aria-label="メッセージを入力"/><button type="submit" className="round-send" disabled={messageMutation.isPending} aria-label="メッセージを送る"><Icon name="send" size={16}/></button></form>}
    {!bottomHidden && nav}
    {toast && <div className="toast" role="status">{toast}</div>}
  </section></main>;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : "時間をおいてもう一度お試しください。";
}

function IdeaDetailView({ idea, replyCount, isOwner, ownSkill, applicationStatus, applicationPending, onLike, onSave, onJoin, onDirectReply, onOpenAuthor }: {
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
      <div className="tag-row">{idea.tags.map(tag => <span className="tag" key={tag}>{tag}</span>)}</div>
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

function ApplicationCollection({ loading, applications, onOpen, onWithdraw }: { loading: boolean; applications: { id: string; idea_id: string; idea_title?: string; message: string; status: string }[]; onOpen: (id: string) => void; onWithdraw: (id: string) => void }) {
  if (loading) return <p className="loading-state">参加申請を読み込んでいます…</p>;
  const visibleApplications = applications.filter(application => application.status !== "approved");
  if (!visibleApplications.length) return <EmptyState title="参加申請はありません" detail="承認された申請はここから消えます。気になるアイデアの詳細から参加を希望できます。"/>;
  return <div className="application-list">{visibleApplications.map(application => <article className="application-row" key={application.id}><button onClick={() => onOpen(application.idea_id)}><b>{application.idea_title ?? "アイデア"}</b><span>{application.message}</span><small>状態：{application.status === "pending" ? "確認待ち" : application.status === "approved" ? "承認済み" : application.status === "rejected" ? "見送り" : "取り消し済み"}</small></button>{application.status === "pending" && <button className="decline-button" onClick={() => onWithdraw(application.id)}>取り消す</button>}</article>)}</div>;
}

function OwnerApplications({ loading, applications, onApprove, onReject }: { loading: boolean; applications: { id: string; user_name?: string; message: string; status: string }[]; onApprove: (id: string) => void; onReject: (id: string) => void }) {
  const pending = applications.filter(application => application.status === "pending");
  return <section className="owner-applications"><div className="reply-heading"><h2>参加申請</h2><span>{pending.length}件</span></div>{loading ? <p className="loading-state">申請を読み込んでいます…</p> : pending.length ? pending.map(application => <article className="application-row" key={application.id}><div><b>{application.user_name ?? "匿名ユーザー"}</b><span>{application.message || "一緒に作りたい"}</span></div><div className="invite-actions"><button className="accept-button" onClick={() => onApprove(application.id)}>承認</button><button className="decline-button" onClick={() => onReject(application.id)}>見送り</button></div></article>) : <p className="muted-copy">新しい参加申請はありません。</p>}</section>;
}

function ProposalThread({ proposal, replies, replyError, colors, ownName, ownSkill, onReply, onAdopt }: {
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

function ReplyAuthor({ own, skill, time }: { own: boolean; skill?: string; time: string }) {
  return <div className="reply-author">
    <span className="reply-author-identity"><b>{own ? "あなた" : "匿名ユーザー"}</b>{skill && <span className="reply-role">{displaySkill(skill)}</span>}</span>
    <span className="reply-time">{relativeTime(time)}</span>
  </div>;
}

function NotificationRow({ item, title, onOpen }: { item: Notification; title?: string; onOpen: () => void }) {
  return <button className="notification-card" onClick={onOpen}>
    <span className="notification-type-icon"><Icon name={item.kind === "application" ? "addUser" : "chat"} size={22}/></span>
    <span className="notification-copy"><b>{title ?? item.title}</b>
      <span className={item.kind === "reply" ? "notification-reply-body" : undefined}>
        {item.kind === "application" ? "一緒に作りたい" : item.kind === "reply" ? `「${item.body}」` : item.body}
      </span>
      <small>{relativeTime(item.created_at)}</small>
    </span>
    {!item.read_at && <span className="unread-dot"/>}
  </button>;
}

function ApplicationNotification({ item, ideaId, onOpen, pending, onRespond }: {
  item: Notification; ideaId: string; onOpen: () => void; pending: boolean; onRespond: (id: string, accept: boolean) => void;
}) {
  const idea = useQuery(ideaDetailQuery(ideaId));
  const applications = useQuery({ queryKey: ["ideas", ideaId, "applications"], queryFn: () => sparkApi.ideaApplications(ideaId) });
  const requests = applications.data?.filter(application => application.status === "pending") ?? [];
  if (idea.data && requests.length) {
    return requests.map(application => <InviteCard key={application.id} title={idea.data.title}
      message={["一緒に作りたい", application.user_skills?.[0]].filter(Boolean).join(" ・ ")}
      pending={pending} onOpen={onOpen} onRespond={accept => onRespond(application.id, accept)}/>);
  }
  return <NotificationRow item={item} title={idea.data?.title} onOpen={onOpen}/>;
}

function InviteCard({ title, message, pending, onOpen, onRespond }: {
  title: string; message: string; pending: boolean; onOpen?: () => void; onRespond: (accept: boolean) => void;
}) {
  const Main = onOpen ? "button" : "div";
  return <div className="invite-card">
    <Main className="invite-main" onClick={onOpen}><span className="notification-type-icon"><Icon name="addUser" size={22}/></span>
      <span><b>{title}</b>{message && <small>{message}</small>}</span>
    </Main>
    <div className="invite-actions">
      <button className="accept-button" disabled={pending} onClick={() => onRespond(true)}>承認</button>
      <button className="decline-button" disabled={pending} onClick={() => onRespond(false)}>拒否</button>
    </div>
  </div>;
}

function GroupRow({ team, onOpen }: { team: Team; onOpen: () => void }) {
  const latestMessage = useQuery({
    queryKey: ["teams", team.id, "messages", "preview"],
    queryFn: () => sparkApi.teamMessages(team.id, 1),
    staleTime: 30_000,
  }).data?.items[0];
  return <button className="group-row" onClick={onOpen}>
    <span className="team-mark">{team.idea_title.slice(0, 1)}</span>
    <span className="group-row-copy"><b>{team.idea_title}</b>
      <small>{latestMessage && !latestMessage.deleted ? `${latestMessage.sender_name}：${latestMessage.body}` : `チームメンバー ${team.member_count}/${team.max_members}人`}</small>
    </span>
    {latestMessage && <time dateTime={latestMessage.created_at}>{relativeTime(latestMessage.created_at)}</time>}
  </button>;
}

function IncomingMessage({ name, message, time }: { name: string; message: string; time: string }) {
  return <div className="incoming-message"><Avatar label={name.slice(0, 1)} size="small"/><div className="bubble-column"><span className="message-name">{name}</span><div className="chat-bubble incoming-bubble">{message}</div><time>{time}</time></div></div>;
}

function OutgoingMessage({ message, time }: { message: string; time: string }) {
  return <div className="outgoing-message"><div className="bubble-column"><div className="chat-bubble outgoing-bubble">{message}</div><time>{time}</time></div></div>;
}
