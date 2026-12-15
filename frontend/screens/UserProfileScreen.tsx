"use client";

import { Avatar,EmptyState,errorMessage,RandomAnonymousAvatar,LoadingState } from "@/components/shared";
import type { ConnectedPageState } from "@/screens/useConnectedPage";

export function UserProfileScreen({ state }: { state: Pick<ConnectedPageState, "selectedTeamId" | "teamDetail" | "publicProfile" | "teamMember" | "profileSkills"> }) {
  const { selectedTeamId, teamDetail, publicProfile, teamMember, profileSkills } = state;
  return ((publicProfile.data || teamMember ? <div className="anonymous-profile">
        {teamMember?.full_name ? <Avatar label={teamMember.full_name.slice(0, 1)} size="large"/> : <RandomAnonymousAvatar size="large"/>}
        <div className="anonymous-profile-copy"><h1>{teamMember?.full_name || "匿名ユーザー"}</h1></div>
        {profileSkills.length > 0 && <div className="anonymous-profile-skills">
          <b>得意分野</b><div className="profile-skill-tags">{profileSkills.map(skill => <span className="tag" key={skill}>{skill}</span>)}</div>
        </div>}
      </div> : publicProfile.isPending && (!selectedTeamId || teamDetail.isPending)
        ? <LoadingState>プロフィールを読み込んでいます…</LoadingState>
        : <EmptyState title="プロフィールを表示できません" detail={errorMessage(publicProfile.error)}/>));
}
