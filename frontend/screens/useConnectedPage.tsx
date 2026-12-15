"use client";

import type { Idea } from "@/lib/contracts";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { FormEvent,useCallback,useEffect,useRef,useState } from "react";


import { anonymousAvatarPalette,FeedCard,Icon,paletteIndex } from "@/components/shared";
import { useIdeaQueries } from "@/hooks/use-idea-queries";
import { useAccountQueries } from "@/hooks/use-account-queries";
import { useTeamQueries } from "@/hooks/use-team-queries";
import { useNotificationQueries } from "@/hooks/use-notification-queries";
import { useApplicationQueries } from "@/hooks/use-application-queries";
import { useIdeaMutations } from "@/hooks/use-idea-mutations";
import { useApplicationMutations } from "@/hooks/use-application-mutations";
import { useProposalMutations } from "@/hooks/use-proposal-mutations";
import { useTeamMutations } from "@/hooks/use-team-mutations";
import { useNotificationMutations } from "@/hooks/use-notification-mutations";

type AppPage = "home" | "search" | "post" | "notifications" | "groups" | "account" | "detail" | "talk" | "summary" | "userProfile" | "myIdeas" | "saved" | "applications" | "login";

export function useConnectedPage() {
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
  const { feedQuery, hasSearchCriteria, searchState, detailQuery, proposals, proposalItems, threadQueries, myIdeas, savedIdeas } = useIdeaQueries({
    homeTab, query, selectedTags, selectedIdeaId, isAuthenticated, authReady, isSearch: page === "search",
  });
  const { me, skills, ownSkill, skillMutation, publicProfile } = useAccountQueries({
    isAuthenticated, authReady, selectedProfileId, isProfile: page === "userProfile", notify,
  });
  const { teams, teamDetail, teamMessages } = useTeamQueries({ isAuthenticated, authReady, selectedTeamId, isTalk: page === "talk" });
  const { notifications, invitations } = useNotificationQueries(isAuthenticated, page === "notifications");
  const { applications, ideaApplications } = useApplicationQueries({
    isAuthenticated, authReady, selectedIdeaId,
    canViewApplications: page === "detail" && Boolean(detailQuery.data && me.data?.public_id === detailQuery.data.author_public_id),
  });

  const { likeMutation, saveMutation, createIdeaMutation } = useIdeaMutations({
    title, description, draftTags, selectedImages, savedDraftIdRef, setSavedDraftId, setTitle, setDescription,
    setDraftTags, setSelectedImages, setHomeTab, navigate, notify,
  });
  const { applyMutation, withdrawApplicationMutation, approveApplicationMutation, rejectApplicationMutation } = useApplicationMutations({ navigate, notify });
  const { proposalMutation, adoptMutation } = useProposalMutations({ selectedIdeaId, setReply, setReplyingTo, setReplyMention, notify });
  const { messageMutation, summaryMutation, summaryConsentMutation } = useTeamMutations({ selectedTeamId, setChatInput, notify });
  const { invitationMutation, notificationReadMutation } = useNotificationMutations({ navigate, notify });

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

  const pageTitle = page === "home" ? "ホーム" : page === "search" ? "検索" : page === "post" ? "アイデアを投稿" : page === "notifications" ? "通知" : page === "groups" ? "グループ" : page === "account" ? "アカウント" : page === "detail" ? "詳細" : isTeamScreen ? teamName : page === "userProfile" ? "ユーザー" : page === "myIdeas" ? "自分の投稿" : page === "applications" ? "参加申請" : "保存した投稿";
  return { page, selectedTeamId, isAuthenticated, authReady, authPending, authError, homeTab, setHomeTab, query, setQuery, groupQuery, setGroupQuery, selectedTags, title, setTitle, description, setDescription, draftTags, setDraftTags, selectedImages, setSelectedImages, savedDraftId, reply, setReply, replyMention, chatInput, setChatInput, showTeamMembers, setShowTeamMembers, toast, fileRef, teamMembersToggleRef, teamMembersPopoverRef, notify, navigate, goBack, focusReplyInput, toggleTag, feedQuery, hasSearchCriteria, searchState, detailQuery, proposals, proposalItems, threadQueries, myIdeas, savedIdeas, me, skills, ownSkill, skillMutation, teams, teamDetail, teamMessages, notifications, invitations, publicProfile, applications, ideaApplications, createIdeaMutation, applyMutation, withdrawApplicationMutation, approveApplicationMutation, rejectApplicationMutation, proposalMutation, adoptMutation, messageMutation, summaryMutation, summaryConsentMutation, invitationMutation, notificationReadMutation, signInWithMicrosoft, signOut, submitIdea, saveIdea, selectImages, submitReply, startReply, handleReplyKeyDown, submitMessage, openIdeaById, openTeam, handleLike, handleSave, handleJoin, homeIdeas, searchResults, activeIdea, replyTarget, replyColors, ownName, activeApplication, renderFeed, teamMember, profileSkills, teamName, messages, notificationItems, seenApplications, invitationItems, homeTabs, nav, isTeamScreen, bottomHidden, pageTitle };
}

export type ConnectedPageState = ReturnType<typeof useConnectedPage>;
