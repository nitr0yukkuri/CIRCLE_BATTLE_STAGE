"use client";

import { Avatar,Header,Icon,RandomAnonymousAvatar,Tabs } from "@/components/shared";
import { AccountScreen } from "@/screens/AccountScreen";
import { ApplicationsScreen } from "@/screens/ApplicationsScreen";
import { DetailOwnerScreen } from "@/screens/DetailOwnerScreen";
import { DetailScreen } from "@/screens/DetailScreen";
import { GroupsScreen } from "@/screens/GroupsScreen";
import { HomeScreen } from "@/screens/HomeScreen";
import { LoginScreen } from "@/screens/LoginScreen";
import { MyIdeasScreen } from "@/screens/MyIdeasScreen";
import { NotificationsScreen } from "@/screens/NotificationsScreen";
import { PostScreen } from "@/screens/PostScreen";
import { SavedScreen } from "@/screens/SavedScreen";
import { SearchScreen } from "@/screens/SearchScreen";
import { SummaryScreen } from "@/screens/SummaryScreen";
import { TalkScreen } from "@/screens/TalkScreen";
import { useConnectedPage } from "@/screens/useConnectedPage";
import { UserProfileScreen } from "@/screens/UserProfileScreen";

export default function ConnectedPage() {
  const state = useConnectedPage();
  const { page, selectedTeamId, isAuthenticated, reply, setReply, replyMention, chatInput, setChatInput, showTeamMembers, setShowTeamMembers, toast, teamMembersToggleRef, teamMembersPopoverRef, navigate, goBack, focusReplyInput, me, teamDetail, createIdeaMutation, proposalMutation, messageMutation, saveIdea, submitReply, handleReplyKeyDown, submitMessage, activeIdea, replyTarget, replyColors, ownName, teamName, nav, isTeamScreen, bottomHidden, pageTitle } = state;
  if (page === "login") return <LoginScreen state={state}/>;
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

      {page === "detail" && activeIdea && me.data?.public_id === activeIdea.author_public_id && <DetailOwnerScreen state={state}/>}

      {page === "talk" && <TalkScreen state={state}/>}

      {page === "summary" && <SummaryScreen state={state}/>}

      {page === "userProfile" && <UserProfileScreen state={state}/>}
    </div>

    {page === "detail" && activeIdea && (isAuthenticated ? <form className="reply-composer detail-composer" onSubmit={submitReply}>{ownName ? <Avatar color={replyColors.get(ownName)} size="small"/> : <RandomAnonymousAvatar size="small"/>}<div className="reply-input-wrap">{replyTarget && <span className="reply-mention">@{(replyMention || replyTarget.author_name) === ownName ? "あなた" : "匿名ユーザー"}</span>}<input ref={focusReplyInput} value={reply} onChange={event => setReply(event.target.value)} onKeyDown={handleReplyKeyDown} placeholder="返信" aria-label="アイデアに返信"/></div><button className="round-send" type="submit" disabled={proposalMutation.isPending} aria-label="返信を送る"><Icon name="send" size={16}/></button></form> : <div className="reply-composer detail-composer guest-composer"><button className="text-link" onClick={() => navigate("login")}>ログインして返信する</button></div>)}
    {page === "talk" && <form className="message-composer" onSubmit={submitMessage}><input value={chatInput} onChange={event => setChatInput(event.target.value)} placeholder="メッセージを入力" aria-label="メッセージを入力"/><button type="submit" className="round-send" disabled={messageMutation.isPending} aria-label="メッセージを送る"><Icon name="send" size={16}/></button></form>}
    {!bottomHidden && nav}
    {toast && <div className="toast" role="status">{toast}</div>}
  </section></main>;
}
