export type Page<T> = { items: T[]; next_cursor: string | null; search_mode?: "keyword" | "semantic" | "keyword_fallback" | null };

export type Idea = {
  id: string;
  title: string;
  description: string;
  background: string | null;
  tags: string[];
  image_positions: number[];
  likes: number;
  proposals: number;
  status: "draft" | "recruiting" | "closed" | "archived";
  max_members: number;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  author_public_id: string;
  author_name: string;
  author_skills?: string[];
  is_liked: boolean;
  is_bookmarked: boolean;
  can_delete: boolean;
};

export type Proposal = {
  id: string;
  body: string;
  author_name: string;
  author_skills?: string[];
  likes: number;
  liked_by_me: boolean;
  adopted_at: string | null;
  created_at: string;
  updated_at: string;
};

export type ProposalReply = { id: string; body: string; author_name: string; author_skills?: string[]; created_at: string };
export type Application = {
  id: string;
  idea_id: string;
  idea_title?: string;
  message: string;
  status: string;
  created_at: string;
  user_public_id?: string;
  user_name?: string;
  user_skills?: string[];
};
export type Invitation = {
  id: string;
  team_id: string;
  idea_title: string;
  inviter_name: string;
  message: string;
  status: string;
  created_at: string;
};
export type Team = {
  id: string;
  idea_id: string;
  idea_title: string;
  idea_description: string;
  idea_background: string | null;
  idea_tags: string[];
  idea_image_positions: number[];
  leader_public_id: string;
  status: string;
  member_count: number;
  max_members: number;
  created_at: string;
  latest_message?: Pick<TeamMessage, "sender_name" | "body" | "created_at" | "deleted"> | null;
};
export type TeamMember = {
  public_id: string;
  anonymous_name: string;
  avatar_path: string | null;
  full_name: string | null;
  role: string;
  joined_at: string;
};
export type TeamDetail = Team & { members: TeamMember[]; can_remove_decisions: boolean; can_generate_final_summary: boolean; can_delete_team: boolean };
export type TeamFinalSummary = {
  status: "pending" | "ready" | "failed";
  text: string | null;
  provider: string | null;
  completed_at: string | null;
  started_at?: string | null;
};
export type TeamDecision = {
  id: string;
  title: string;
  body: string;
  status: "undecided" | "decided";
  author_public_id: string;
  author_name: string;
  created_at: string;
  updated_at: string;
  source_message_id: string | null;
};
export type TeamMessage = {
  id: string;
  sender_public_id: string;
  sender_name: string;
  body: string;
  created_at: string;
  edited_at: string | null;
  deleted: boolean;
};
export type Notification = {
  id: string;
  kind: "application" | "approval" | "invitation" | "chat_message" | "reply";
  title: string;
  body: string;
  reference_type: string | null;
  reference_id: string | null;
  read_at: string | null;
  created_at: string;
};
export type Me = {
  public_id: string;
  anonymous_name: string;
  avatar_path: string | null;
  username: string | null;
  full_name: string | null;
  department: string | null;
  share_full_name_with_team: boolean;
  share_department_with_team: boolean;
  created_at: string;
};
export type PublicProfile = {
  public_id: string;
  anonymous_name: string;
  avatar_path: string | null;
  created_at: string;
  skills?: string[];
  ideas: Idea[];
};
export type Reaction = { active: boolean; count: number };
