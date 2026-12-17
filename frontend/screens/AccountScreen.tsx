"use client";

import { Icon } from "@/components/shared";
import { skillOptions } from "@/screens/constants";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function AccountScreen({ state }: { state: Pick<ConnectedPageState, "isAuthenticated" | "identityDisplayName" | "authReady" | "authPending" | "navigate" | "me" | "skills" | "ownSkill" | "skillMutation" | "signOut"> }) {
  const { isAuthenticated, identityDisplayName, authReady, authPending, navigate, me, skills, ownSkill, skillMutation, signOut } = state;
  const displayName = isAuthenticated
    ? identityDisplayName || me.data?.full_name || me.data?.username || me.data?.anonymous_name || "匿名ユーザー"
    : "匿名ユーザー";
  return (<><div className="account-profile"><div className="account-avatar">{displayName.slice(0, 1)}</div><div><h2>{displayName}</h2><p>{!authReady ? "ログイン状態を確認しています" : isAuthenticated ? <>Microsoft アカウントでログイン中{me.data?.share_full_name_with_team && me.data.full_name && <><br/>チームに参加すると、メンバーにこの名前が表示されます。</>}</> : "アカウント情報はログイン後に表示されます"}</p></div></div>
        <div className="skill-section"><h2>得意分野</h2>{skillOptions.map(skill => <label className="skill-option" key={skill}>
          <input type="radio" name="skill" value={skill} checked={ownSkill === skill}
            disabled={!isAuthenticated || !skills.isSuccess || skillMutation.isPending} onChange={() => skillMutation.mutate(skill)}/>
          <span>{skill}</span>
        </label>)}</div>
        <div className="account-links"><button className="account-link" onClick={() => navigate("myIdeas")}><span>自分の投稿</span><Icon name="chevronRight" size={18}/></button><button className="account-link" onClick={() => navigate("saved")}><span>保存した投稿</span><Icon name="chevronRight" size={18}/></button><button className="account-link" onClick={() => navigate("applications")}><span>保留中の申請</span><Icon name="chevronRight" size={18}/></button></div><button className="logout-button" disabled={!authReady || authPending} onClick={() => isAuthenticated ? void signOut() : navigate("login")}>{isAuthenticated ? "ログアウト" : "ログイン"}</button></>);
}
