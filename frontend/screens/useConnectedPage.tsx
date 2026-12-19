"use client";

import type { Idea } from "@/lib/contracts";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { usersApi } from "@/lib/api/users";
import { useQueryClient } from "@tanstack/react-query";
import { FormEvent,useEffect,useRef,useState } from "react";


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
import { usePostDraft } from "@/hooks/use-post-draft";
import { useBottomNavIndicator } from "@/hooks/use-bottom-nav-indicator";
import { useReplyComposer, useReplyActions } from "@/hooks/use-reply-composer";
import { usePageTransition } from "@/hooks/use-page-transition";
import type { PageTransition } from "@/hooks/use-page-transition";
import { useScreenScroll } from "@/hooks/use-screen-scroll";
import { usePullToRefresh } from "@/hooks/use-pull-to-refresh";

type AppPage = "home" | "search" | "post" | "notifications" | "groups" | "account" | "detail" | "talk" | "teamIdea" | "summary" | "userProfile" | "myIdeas" | "saved" | "applications" | "login";
type AppRoute = { page: AppPage; ideaId: string; teamId: string; profileId: string; messageId?: string };

const APP_PAGES: AppPage[] = ["home", "search", "post", "notifications", "groups", "account", "detail", "talk", "teamIdea", "summary", "userProfile", "myIdeas", "saved", "applications", "login"];

function getIdentityDisplayName(userMetadata: Record<string, unknown> | undefined): string | undefined {
  if (!userMetadata) return undefined;

  for (const key of ["full_name", "name", "display_name"]) {
    const value = userMetadata[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }

  const givenName = typeof userMetadata.given_name === "string" ? userMetadata.given_name.trim() : "";
  const familyName = typeof userMetadata.family_name === "string" ? userMetadata.family_name.trim() : "";
  const combinedName = [givenName, familyName].filter(Boolean).join(" ");
  return combinedName || undefined;
}

const BACK_NAVIGABLE_PAGES = new Set<AppPage>([
  "account", "applications", "detail", "myIdeas", "saved", "summary", "talk", "teamIdea", "userProfile",
]);
const TEAM_PAGES = new Set<AppPage>(["talk", "teamIdea", "summary"]);

export function useConnectedPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState<AppPage>("home");
  const { pageTransition, setPageTransition, runPageTransition } = usePageTransition(page);
  const [selectedIdeaId, setSelectedIdeaId] = useState("");
  const [selectedTeamId, setSelectedTeamId] = useState("");
  const [selectedMessageId, setSelectedMessageId] = useState("");
  const [selectedProfileId, setSelectedProfileId] = useState("");
  const navigationStack = useRef<AppRoute[]>([]);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [identityDisplayName, setIdentityDisplayName] = useState<string | undefined>();
  const [authReady, setAuthReady] = useState(false);
  const [authPending, setAuthPending] = useState(false);
  const [authError, setAuthError] = useState("");
  const [homeTab, setHomeTab] = useState("おすすめ");
  const [query, setQuery] = useState("");
  const [groupQuery, setGroupQuery] = useState("");
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const { title, setTitle, description, setDescription, draftTags, setDraftTags, editingIdea, setEditingIdea,
    selectedImages, setSelectedImages, savedDraftId, setSavedDraftId, activeDraft, setActiveDraft,
    showDraftList, setShowDraftList, fileRef, savedDraftIdRef, restoreDraft, selectImages: selectDraftImages } = usePostDraft();
  const { reply, setReply, replyingTo, setReplyingTo, replyMention, setReplyMention, setFocusReply, replyInputRef, focusReplyInput } = useReplyComposer();
  const [chatInput, setChatInput] = useState("");
  const [showTeamMembers, setShowTeamMembers] = useState(false);
  const teamMembersReturnId = useRef<string | null>(null);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const teamMembersToggleRef = useRef<HTMLButtonElement>(null);
  const teamMembersPopoverRef = useRef<HTMLDivElement>(null);
  const bottomNavRef = useRef<HTMLElement>(null);
  const bottomNavIndicatorRef = useRef<HTMLSpanElement>(null);
  const markingChatNotificationIds = useRef(new Set<string>());
  const syncedIdentityName = useRef<string | null>(null);
  const scrollViewKey = JSON.stringify([page, selectedIdeaId, selectedTeamId, selectedProfileId, page === "home" ? homeTab : null]);
  const { screenScrollRef, rememberScrollPosition, scrollToTop, scrollToPosition } = useScreenScroll(scrollViewKey);
  const initiallyScrolledTalkTeams = useRef(new Set<string>());

  const notify = (message: string) => {
    setToast(message);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2800);
  };

  const readInitialRoute = () => {
    const url = new URL(window.location.href);
    const screen = url.searchParams.get("screen") as AppPage | null;
    const requestedPage = screen && APP_PAGES.includes(screen) ? screen : "home";
    const auth = url.searchParams.get("auth");
    const initialPage = auth === "error" || auth === "domain-error" ? "login" : requestedPage;
    const initialRoute: AppRoute = {
      page: initialPage,
      ideaId: initialPage === requestedPage ? url.searchParams.get("idea") ?? "" : "",
      teamId: initialPage === requestedPage ? url.searchParams.get("team") ?? "" : "",
      profileId: initialPage === requestedPage ? url.searchParams.get("user") ?? "" : "",
    };
    navigationStack.current = [initialRoute];
    setPage(initialRoute.page);
    setSelectedIdeaId(initialRoute.ideaId);
    setSelectedTeamId(initialRoute.teamId);
    setSelectedProfileId(initialRoute.profileId);
    if (auth === "error" || auth === "domain-error") {
      setAuthError(auth === "domain-error" ? "@ecc.ac.jp のメールアドレスでログインしてください。" : "ログインできませんでした。もう一度お試しください。");
    }

    // Accept old screen URLs once, then keep normal in-app navigation on one URL.
    for (const key of ["screen", "idea", "team", "user", "auth"]) url.searchParams.delete(key);
    const cleanUrl = url.pathname + url.search + url.hash;
    if (cleanUrl !== window.location.pathname + window.location.search + window.location.hash) {
      window.history.replaceState(window.history.state, "", cleanUrl);
    }
  };

  useEffect(() => {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setAuthReady(true); return; }
    let active = true;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (active) {
        if (event === "SIGNED_OUT") {
          queryClient.clear();
          syncedIdentityName.current = null;
        }
        setIsAuthenticated(Boolean(session?.user));
        setIdentityDisplayName(getIdentityDisplayName(session?.user?.user_metadata));
        setAuthReady(true);
      }
    });
    void supabase.auth.getUser().then(({ data }) => {
      if (active) {
        setIsAuthenticated(Boolean(data.user));
        setIdentityDisplayName(getIdentityDisplayName(data.user?.user_metadata));
        setAuthReady(true);
      }
    }).catch(() => { if (active) setAuthReady(true); });
    return () => { active = false; subscription.unsubscribe(); if (toastTimer.current) clearTimeout(toastTimer.current); };
  }, [queryClient]);

  useEffect(() => {
    readInitialRoute();
  }, []);

  useEffect(() => {
    if (isAuthenticated) void queryClient.invalidateQueries({ queryKey: ["ideas"] });
  }, [isAuthenticated, queryClient]);

  useEffect(() => {
    if (authReady && page === "post" && !isAuthenticated) navigate("login");
  }, [authReady, isAuthenticated, page]);

  function navigate(next: AppPage, params: { idea?: string; team?: string; user?: string; message?: string } = {}, replace = false, transition?: PageTransition) {
    const pageTransition = transition ?? (!replace && BACK_NAVIGABLE_PAGES.has(next) ? "forward" : null);
    const updateRoute = () => {
      rememberScrollPosition();
      const nextRoute: AppRoute = { page: next, ideaId: params.idea ?? "", teamId: params.team ?? "", profileId: params.user ?? "", messageId: params.message };
      if (replace && navigationStack.current.length) navigationStack.current[navigationStack.current.length - 1] = nextRoute;
      else navigationStack.current.push(nextRoute);
      setPage(next);
      const keepTeamMembersForProfile = next === "userProfile" && showTeamMembers && Boolean(params.team) && params.team === selectedTeamId;
      teamMembersReturnId.current = keepTeamMembersForProfile ? selectedTeamId : null;
      if (!keepTeamMembersForProfile) setShowTeamMembers(false);
      setReplyingTo("");
      setReply("");
      setFocusReply(false);
      setSelectedIdeaId(params.idea ?? "");
      setSelectedTeamId(params.team ?? "");
      setSelectedMessageId(params.message ?? "");
      setSelectedProfileId(params.user ?? "");
      setToast("");
    };
    if (pageTransition) runPageTransition(pageTransition, updateRoute);
    else {
      setPageTransition(null);
      updateRoute();
    }
  }

  function goBack(fallback: AppPage) {
    const stack = navigationStack.current;
    if (stack.length > 1) {
      rememberScrollPosition();
      stack.pop();
      const previous = stack[stack.length - 1];
      if (!previous) {
        navigate(fallback, {}, true, "back");
        return;
      }
      const restoreTeamMembers = teamMembersReturnId.current !== null && TEAM_PAGES.has(previous.page) && teamMembersReturnId.current === previous.teamId;
      teamMembersReturnId.current = null;
      runPageTransition("back", () => {
        if (!restoreTeamMembers) setShowTeamMembers(false);
        setPage(previous.page);
        setSelectedIdeaId(previous.ideaId);
        setSelectedTeamId(previous.teamId);
        setSelectedMessageId(previous.messageId ?? "");
        setSelectedProfileId(previous.profileId);
        setReplyingTo("");
        setReply("");
        setFocusReply(false);
        setToast("");
      });
      return;
    }
    navigate(fallback, {}, true, "back");
  }

  function selectNavPage(target: AppPage) {
    if (target === page) {
      scrollToTop();
      return;
    }
    bottomNavIndicatorRef.current?.classList.add("is-ready");
    bottomNavRef.current?.classList.add("has-moving-indicator");
    navigate(target);
  }

  function selectHomeTab(tab: string) {
    rememberScrollPosition();
    setHomeTab(tab);
  }

  useEffect(() => {
    if (!showTeamMembers || !TEAM_PAGES.has(page)) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node &&
          !teamMembersToggleRef.current?.contains(target) &&
          !teamMembersPopoverRef.current?.contains(target)) setShowTeamMembers(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () => document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [page, showTeamMembers]);

  useBottomNavIndicator(page, bottomNavRef, bottomNavIndicatorRef);

  const toggleTag = (tag: string) => setSelectedTags(current => current.includes(tag) ? current.filter(value => value !== tag) : [...current, tag]);
  const { feedQuery, hasSearchCriteria, searchState, detailQuery, proposals, proposalItems, threadQueries, myIdeas, savedIdeas } = useIdeaQueries({
    homeTab, query, selectedTags, selectedIdeaId, isAuthenticated, authReady, isSearch: page === "search",
  });
  const refreshIdeaList = async () => {
    if (page === "home") return feedQuery.refetch();
    if (page === "search" && hasSearchCriteria) return searchState.refetch();
  };
  const { pullDistance, isRefreshing } = usePullToRefresh(
    screenScrollRef,
    page,
    page === "home" || (page === "search" && hasSearchCriteria),
    refreshIdeaList,
  );
  const { me, skills, ownSkill, skillMutation, publicProfile } = useAccountQueries({
    isAuthenticated, authReady, selectedProfileId, isProfile: page === "userProfile", notify,
  });

  useEffect(() => {
    if (!isAuthenticated || !authReady) {
      if (!isAuthenticated) syncedIdentityName.current = null;
      return;
    }
    const name = identityDisplayName?.trim();
    if (!name || !me.isSuccess || !me.data || me.data.full_name?.trim()) return;
    if (syncedIdentityName.current === name) return;

    syncedIdentityName.current = name;
    void usersApi.updateMe({ full_name: name, share_full_name_with_team: true })
      .then(updated => queryClient.setQueryData(["me"], updated))
      .catch(() => notify("Microsoftアカウント名をチーム用プロフィールに同期できませんでした"));
  }, [authReady, identityDisplayName, isAuthenticated, me.data, me.isSuccess, notify, queryClient]);
  const { teams, teamDetail, teamMessages } = useTeamQueries({ isAuthenticated, authReady, selectedTeamId, isTalk: page === "talk" });
  useEffect(() => {
    if (page !== "talk" || !selectedTeamId || selectedMessageId || teamDetail.isPending || teamDetail.isError || teamMessages.isPending || teamMessages.isError || initiallyScrolledTalkTeams.current.has(selectedTeamId)) return;
    const scroll = screenScrollRef.current;
    if (!scroll) return;
    const frame = window.requestAnimationFrame(() => {
      scroll.scrollTop = scroll.scrollHeight;
      initiallyScrolledTalkTeams.current.add(selectedTeamId);
      rememberScrollPosition();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [page, selectedTeamId, selectedMessageId, teamDetail.isPending, teamDetail.isError, teamMessages.isPending, teamMessages.isError, teamMessages.data?.items.length, screenScrollRef, rememberScrollPosition]);
  const { notifications, invitations } = useNotificationQueries(isAuthenticated, page === "notifications");
  const { applications } = useApplicationQueries({ isAuthenticated, authReady });

  const { likeMutation, saveMutation, updateIdeaMutation, closeRecruitmentMutation, deleteIdeaMutation, createIdeaMutation } = useIdeaMutations({
    title, description, draftTags, selectedImages, savedDraftIdRef, setSavedDraftId, setActiveDraft, setTitle, setDescription,
    setDraftTags, setSelectedImages, setHomeTab, setEditingIdea, navigate, notify,
  });
  const { applyMutation, withdrawApplicationMutation, approveApplicationMutation, rejectApplicationMutation } = useApplicationMutations({ navigate, notify });
  const { proposalMutation, deleteProposalMutation, sendProposalInvitationMutation, cancelProposalInvitationMutation } = useProposalMutations({ setReply, setReplyingTo, setReplyMention, notify });
  const { messageMutation } = useTeamMutations({ selectedTeamId, setChatInput, notify });
  const { invitationMutation, notificationReadMutation, chatNotificationsReadMutation } = useNotificationMutations({ notify });

  useEffect(() => {
    if (!isAuthenticated || page !== "talk" || !selectedTeamId) return;
    const unreadIds = (notifications.data?.items ?? [])
      .filter(item => item.kind === "chat_message" && item.reference_type === "team" && item.reference_id === selectedTeamId && !item.read_at)
      .map(item => item.id)
      .filter(id => !markingChatNotificationIds.current.has(id));
    if (!unreadIds.length) return;
    unreadIds.forEach(id => markingChatNotificationIds.current.add(id));
    chatNotificationsReadMutation.mutate(unreadIds, {
      onSettled: () => unreadIds.forEach(id => markingChatNotificationIds.current.delete(id)),
    });
  }, [isAuthenticated, page, selectedTeamId, notifications.data?.items, chatNotificationsReadMutation.mutate]);

  async function signInWithMicrosoft() {
    const supabase = getSupabaseBrowserClient();
    if (!supabase) { setAuthError("ログイン設定がありません。"); return; }
    setAuthError(""); setAuthPending(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "azure",
        options: { scopes: "email profile", redirectTo: `${window.location.origin}/auth/callback` },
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
    setActiveDraft(null);
    setShowDraftList(false);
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
  function selectImages(files: FileList | null) { selectDraftImages(files, notify); }
  const { submitReply, startReply, handleReplyKeyDown } = useReplyActions({ reply, replyingTo, setReply, setReplyingTo, setReplyMention, setFocusReply, replyInputRef, selectedIdeaId, isAuthenticated, authReady, navigate, proposalMutation });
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
  function handleEditIdea(idea: Idea) { runPageTransition("forward", () => setEditingIdea(idea)); }
  function closeEditingIdea() { runPageTransition("back", () => setEditingIdea(null)); }
  function handleDeleteIdea(idea: Idea) {
    if (!window.confirm(`「${idea.title}」を削除しますか？\nこの操作は取り消せません。`)) return;
    deleteIdeaMutation.mutate({ ideaId: idea.id, returnHome: page === "detail" || isTeamScreen });
  }
  function handleCloseRecruitment(idea: Idea) {
    if (!window.confirm("このアイデアの募集を終了しますか？\n終了すると他のユーザーは参加を希望できず、ホームと検索にも表示されなくなります。")) return;
    closeRecruitmentMutation.mutate(idea.id);
  }
  function handleJoin(ideaId: string) {
    if (!isAuthenticated) { navigate("login"); return; }
    const pending = applications.data?.find(application => application.idea_id === ideaId && application.status === "pending");
    if (pending) withdrawApplicationMutation.mutate(pending.id);
    else applyMutation.mutate(ideaId);
  }

  const notMine = (idea: Idea) => !me.data?.public_id || idea.author_public_id !== me.data.public_id;
  const isNotClosed = (idea: Idea) => idea.status !== "closed";
  const homeIdeas = (feedQuery.data?.items ?? []).filter(idea => notMine(idea) && isNotClosed(idea));
  const searchResults = (searchState.data?.pages.flatMap(result => result.items) ?? [])
    .filter(idea => notMine(idea) && isNotClosed(idea) && selectedTags.every(tag => idea.tags.includes(tag)));
  const activeIdea = detailQuery.data;
  const replyTarget = proposalItems.find(item => item.id === replyingTo);
  const ownName = isAuthenticated ? me.data?.anonymous_name : undefined;
  const ideaAuthorName = activeIdea?.author_name;
  const replyColors = new Map<string, string>();
  const threadOffset = paletteIndex(selectedIdeaId);
  // Reply aliases are unique per profile, but colors are assigned inside this idea thread only.
  function addReplyColor(name: string) {
    if (!replyColors.has(name)) {
      const isIdeaAuthor = name === ideaAuthorName;
      if (isIdeaAuthor) {
        replyColors.set(name, anonymousAvatarPalette[threadOffset]);
        return;
      }
      const assignedReplyCount = [...replyColors.keys()].filter(existingName => existingName !== ideaAuthorName).length;
      const colorOffset = threadOffset + 1 + assignedReplyCount % (anonymousAvatarPalette.length - 1);
      replyColors.set(name, anonymousAvatarPalette[colorOffset % anonymousAvatarPalette.length]);
    }
  }
  proposalItems.forEach((proposal, index) => {
    addReplyColor(proposal.author_name);
    threadQueries[index].data?.forEach(reply => addReplyColor(reply.author_name));
  });
  if (ownName) addReplyColor(ownName);
  const activeApplication = applications.data?.find(application => application.idea_id === activeIdea?.id && ["pending", "approved"].includes(application.status));
  const renderFeed = (ideas: Idea[], className = "", showRecruitmentActions = false) => <div className={`feed-list ${className}`}>
    {ideas.map(idea => <FeedCard key={idea.id} idea={idea} onOpen={() => openIdea(idea)} onDirectReply={() => openIdeaForReply(idea)}
      onLike={() => handleLike(idea)} onSave={() => handleSave(idea)} onEdit={() => handleEditIdea(idea)} onDelete={() => handleDeleteIdea(idea)}
      onCloseRecruitment={showRecruitmentActions ? () => handleCloseRecruitment(idea) : undefined}
      closeRecruitmentPending={closeRecruitmentMutation.isPending && closeRecruitmentMutation.variables === idea.id}
      currentUserId={me.data?.public_id} ownSkill={ownSkill}/>)}
  </div>;
  const teamMember = teamDetail.data?.members.find(member => member.public_id === selectedProfileId);
  const profileSkills = selectedProfileId === me.data?.public_id
    ? (ownSkill ? [ownSkill] : [])
    : publicProfile.data?.skills ?? [];
  const teamName = teamDetail.data?.idea_title ?? teams.data?.find(team => team.id === selectedTeamId)?.idea_title ?? "チーム";
  const messages = [...(teamMessages.data?.items ?? [])].reverse();
  const notificationItems = (notifications.data?.items ?? []).filter(item => !["invitation", "chat_message", "application"].includes(item.kind));
  const invitationItems = (invitations.data ?? []).filter(item => item.status === "pending");
  const homeTabs = ["おすすめ", "新着"];
  const hasUnreadChatMessages = (notifications.data?.items ?? []).some(item => item.kind === "chat_message" && !item.read_at);
  const hasUnreadNotifications = (notifications.data?.items ?? []).some(item => item.kind !== "chat_message" && !item.read_at);
  const nav = <nav ref={bottomNavRef} className="bottom-nav" aria-label="メインメニュー"><span ref={bottomNavIndicatorRef} className="bottom-nav-indicator" aria-hidden="true"/>{([["home", "ホーム", "home"], ["search", "検索", "search"], ["post", "投稿", "plus"], ["notifications", "通知", "bell"], ["groups", "グループ", "group"]] as [AppPage, string, string][]).map(([target, label, icon]) => <button key={target} className={`nav-item nav-item-${target} ${page === target ? "nav-active" : ""}`} onClick={() => selectNavPage(target)} aria-label={label} aria-current={page === target ? "page" : undefined}><span className="nav-icon-wrap"><Icon name={icon} size={21} strokeWidth={page === target ? (["search", "post"].includes(target) ? 2.8 : 2.5) : 1.8}/>{((target === "groups" && hasUnreadChatMessages) || (target === "notifications" && hasUnreadNotifications)) && <span className="nav-unread-dot" aria-hidden="true"/>}</span><span className="nav-label">{label}</span></button>)}</nav>;
  const isTeamScreen = page === "talk" || page === "teamIdea" || page === "summary";
  const bottomHidden = isTeamScreen || ["detail", "account", "myIdeas", "saved", "applications", "userProfile"].includes(page);

  const pageTitle = page === "home" ? "ホーム" : page === "search" ? "検索" : page === "post" ? "アイデアを投稿" : page === "notifications" ? "通知" : page === "groups" ? "グループ" : page === "account" ? "アカウント" : page === "detail" ? "詳細" : isTeamScreen ? teamName : page === "userProfile" ? "ユーザー" : page === "myIdeas" ? "自分の投稿" : page === "applications" ? "保留中の申請" : "保存した投稿";
  return { page, pageTransition, screenScrollRef, scrollToPosition, pullDistance, isRefreshing, selectedTeamId, selectedMessageId, isAuthenticated, identityDisplayName, authReady, authPending, authError, homeTab, selectHomeTab, query, setQuery, groupQuery, setGroupQuery, selectedTags, title, setTitle, description, setDescription, draftTags, setDraftTags, selectedImages, setSelectedImages, savedDraftId, activeDraft, showDraftList, setShowDraftList, restoreDraft, editingIdea, setEditingIdea, closeEditingIdea, updateIdeaMutation, closeRecruitmentMutation, handleCloseRecruitment, reply, setReply, replyMention, chatInput, setChatInput, showTeamMembers, setShowTeamMembers, toast, fileRef, teamMembersToggleRef, teamMembersPopoverRef, notify, navigate, goBack, focusReplyInput, toggleTag, feedQuery, hasSearchCriteria, searchState, detailQuery, proposals, proposalItems, threadQueries, myIdeas, savedIdeas, me, skills, ownSkill, skillMutation, teams, teamDetail, teamMessages, notifications, invitations, publicProfile, applications, createIdeaMutation, applyMutation, withdrawApplicationMutation, approveApplicationMutation, rejectApplicationMutation, proposalMutation, deleteProposalMutation, sendProposalInvitationMutation, cancelProposalInvitationMutation, messageMutation, invitationMutation, notificationReadMutation, deleteIdeaMutation, signInWithMicrosoft, signOut, submitIdea, saveIdea, selectImages, submitReply, startReply, handleReplyKeyDown, submitMessage, openIdeaById, openTeam, handleLike, handleSave, handleEditIdea, handleDeleteIdea, handleJoin, homeIdeas, searchResults, activeIdea, replyTarget, replyColors, ownName, activeApplication, renderFeed, teamMember, profileSkills, teamName, messages, notificationItems, invitationItems, homeTabs, nav, isTeamScreen, bottomHidden, pageTitle };
}

export type ConnectedPageState = ReturnType<typeof useConnectedPage>;
