"use client";

import { Avatar,Header,Icon,RandomAnonymousAvatar,Tabs,teamAvatarColor } from "@/components/shared";
import { AccountScreen } from "@/screens/AccountScreen";
import { ApplicationsScreen } from "@/screens/ApplicationsScreen";
import { DetailScreen } from "@/screens/DetailScreen";
import { GroupSearchControl,GroupsScreen } from "@/screens/GroupsScreen";
import { HomeScreen } from "@/screens/HomeScreen";
import { LoginScreen } from "@/screens/LoginScreen";
import { MyIdeasScreen } from "@/screens/MyIdeasScreen";
import { NotificationsScreen } from "@/screens/NotificationsScreen";
import { DraftListModal } from "@/screens/DraftListModal";
import { PostScreen } from "@/screens/PostScreen";
import { SavedScreen } from "@/screens/SavedScreen";
import { SearchControls,SearchScreen } from "@/screens/SearchScreen";
import { SummaryScreen } from "@/screens/SummaryScreen";
import { TalkScreen } from "@/screens/TalkScreen";
import { TeamIdeaScreen } from "@/screens/TeamIdeaScreen";
import { useConnectedPage } from "@/screens/useConnectedPage";
import { UserProfileScreen } from "@/screens/UserProfileScreen";
import { useMobileInput } from "@/hooks/use-mobile-input";
import type { CSSProperties } from "react";

export default function ConnectedPage() {
  const state = useConnectedPage();
  const { shellRef, keyboardOffset } = useMobileInput();
  const { page, pageTransition, selectedTeamId, isAuthenticated, identityDisplayName, reply, setReply, replyMention, chatInput, setChatInput, showTeamMembers, setShowTeamMembers, showDraftList, setShowDraftList, toast, teamMembersToggleRef, teamMembersPopoverRef, navigate, goBack, focusReplyInput, me, teamDetail, createIdeaMutation, proposalMutation, messageMutation, submitReply, handleReplyKeyDown, submitMessage, activeIdea, replyTarget, replyColors, ownName, teamName, nav, isTeamScreen, bottomHidden, pageTitle, pullDistance, isRefreshing, editingIdea, closeEditingIdea, updateIdeaMutation } = state;
  const teamMarkStyle = selectedTeamId ? { backgroundColor: teamAvatarColor(selectedTeamId) } : undefined;
  if (page === "login") return <LoginScreen state={state}/>;
  return <main className="viewport"><section ref={shellRef} style={{ "--keyboard-offset": `${keyboardOffset}px` } as CSSProperties} className={`app-shell ${pageTransition ? `page-transition-${pageTransition}` : ""} ${keyboardOffset > 0 ? "keyboard-open" : ""}`}>
    {isTeamScreen ? <header className="topbar team-topbar talk-topbar">
      <button className="icon-button back-button" aria-label="戻る" onClick={() => goBack("groups")}><Icon name="back"/></button>
      <span className="team-mark" style={teamMarkStyle}>{teamName.slice(0, 1)}</span>
      <div className="team-heading"><b>{teamName}</b>
        <button ref={teamMembersToggleRef} className="team-members-toggle" aria-expanded={showTeamMembers} onClick={() => setShowTeamMembers(value => !value)}>チームメンバー {teamDetail.data?.members.length ?? "…"}人</button>
      </div>
    </header> : <Header title={pageTitle}
      onBack={["myIdeas", "saved", "applications"].includes(page) ? () => goBack("account") : ["detail", "account", "userProfile"].includes(page) ? () => goBack("home") : undefined}
      onProfile={["home", "search", "notifications", "groups"].includes(page) ? () => navigate("account") : undefined}
      profileLabel={isAuthenticated ? identityDisplayName || me.data?.full_name || me.data?.username || me.data?.anonymous_name || "匿名ユーザー" : "匿名ユーザー"}
      right={page === "post" ? <button className="draft-button" disabled={createIdeaMutation.isPending} onClick={() => setShowDraftList(true)}>下書き</button> : undefined}/>}
    {isTeamScreen && showTeamMembers && <div ref={teamMembersPopoverRef} className="team-members-popover" aria-label="現在のチームメンバー">
      {(teamDetail.data?.members ?? []).map(member => {
        const name = member.full_name || member.anonymous_name;
        return <button className="team-member" key={member.public_id} onClick={() => navigate("userProfile", { user: member.public_id, team: selectedTeamId })}>
          <Avatar label={name.slice(0, 1)}/><span>{name}</span>
        </button>;
      })}
    </div>}
    {isTeamScreen && <Tabs className="team-tabs" items={["トーク", "アイデア詳細", "まとめ"]} selected={page === "talk" ? "トーク" : page === "teamIdea" ? "アイデア詳細" : "まとめ"}
      onSelect={value => navigate(value === "トーク" ? "talk" : value === "アイデア詳細" ? "teamIdea" : "summary", { team: selectedTeamId }, true)}/>}
    {page === "search" && <SearchControls state={state}/>}
    {page === "groups" && <GroupSearchControl state={state}/>}
    <div ref={state.screenScrollRef} className={`screen-scroll ${page === "post" ? "scroll-post" : ""} ${page === "search" ? "scroll-search" : ""} ${page === "groups" ? "scroll-groups" : ""} ${page === "talk" ? "scroll-chat" : ""} ${page === "teamIdea" ? "scroll-team-idea" : ""} ${page === "summary" ? "scroll-summary" : ""} ${page === "detail" ? "scroll-detail" : ""} ${["account", "myIdeas", "saved", "applications"].includes(page) ? "scroll-account" : ""} ${page === "userProfile" ? "scroll-profile" : ""}`} key={page}>
      {(page === "home" || page === "search") && <div className={`pull-refresh-indicator ${isRefreshing ? "is-refreshing" : ""}`} style={{ height: `${isRefreshing ? 42 : pullDistance}px` }} role="status" aria-live="polite" aria-label={isRefreshing ? "更新中" : undefined} aria-hidden={!isRefreshing}>
        <span style={{ transform: isRefreshing ? undefined : `rotate(${pullDistance * 6}deg)` }}><Icon name="refresh" size={16}/></span>
      </div>}
      {page === "home" && <HomeScreen state={state}/>}

      {page === "search" && <SearchScreen state={state}/>}

      {page === "post" && <PostScreen state={state}/>}

      {page === "notifications" && <NotificationsScreen state={state}/>}

      {page === "groups" && <GroupsScreen state={state}/>}

      {page === "account" && <AccountScreen state={state}/>}

      {page === "myIdeas" && <MyIdeasScreen state={state}/>}
      {page === "saved" && <SavedScreen state={state}/>}
      {page === "applications" && <ApplicationsScreen state={state}/>}

      {page === "detail" && <DetailScreen state={state}/>}

      {page === "talk" && <TalkScreen key={selectedTeamId} state={state}/>}

      {page === "teamIdea" && <TeamIdeaScreen state={state}/>}

      {page === "summary" && <SummaryScreen state={state}/>}

      {page === "userProfile" && <UserProfileScreen state={state}/>}
    </div>

    {page === "post" && showDraftList && <DraftListModal state={state}/>}

    {page === "detail" && activeIdea && (isAuthenticated ? (
      <form className="reply-composer detail-composer" onSubmit={event => event.preventDefault()}>
        {ownName ? <Avatar color={replyColors.get(ownName)} size="small"/> : <RandomAnonymousAvatar size="small"/>}
        <div className="reply-input-wrap">
          {replyTarget && <span className="reply-mention">@{(replyMention || replyTarget.author_name) === ownName ? "あなた" : "匿名ユーザー"}</span>}
          <input
            ref={focusReplyInput} value={reply} onChange={event => setReply(event.target.value)}
            onKeyDown={handleReplyKeyDown} enterKeyHint="enter"
            placeholder="返信" aria-label="アイデアに返信"
          />
        </div>
        <button className="round-send" type="button" onClick={submitReply} disabled={proposalMutation.isPending} aria-label="返信を送る">
          <Icon name="send" size={16}/>
        </button>
      </form>
    ) : <div className="reply-composer detail-composer guest-composer"><button className="text-link" onClick={() => navigate("login")}>ログインして返信する</button></div>)}
    {page === "talk" && <form className="message-composer" onSubmit={submitMessage}><input value={chatInput} onChange={event => setChatInput(event.target.value)} placeholder="メッセージを入力" aria-label="メッセージを入力"/><button type="submit" className="round-send" disabled={messageMutation.isPending || teamDetail.isLoadingError || state.teamMessages.isLoadingError} aria-label="メッセージを送る"><Icon name="send" size={16}/></button></form>}
    {!bottomHidden && nav}
    {editingIdea && <section className="idea-edit-page">
      <Header title="投稿を編集" onBack={closeEditingIdea}/>
      <div className="screen-scroll edit-idea-scroll"><PostScreen key={editingIdea.id} state={state} editingIdea={editingIdea} isSaving={updateIdeaMutation.isPending}
        onEditSave={values => updateIdeaMutation.mutate({ ideaId: editingIdea.id, ...values })}/></div>
    </section>}
    {toast && <div className="toast" role="status">{toast}</div>}
  </section></main>;
}
