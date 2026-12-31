// Bentuk data yang dikirim API Peace (dipakai komponen klien).
export interface UserSummary {
  id: string; username: string; display_name: string;
  avatar_url: string | null; is_protected: boolean;
}

export interface MediaView {
  id: string; kind: 'image' | 'video'; url: string | null; thumb_url: string | null;
  orig_url: string | null; width: number | null; height: number | null;
  duration_ms: number | null; blur_hash: string | null; alt_text: string | null; mime_type: string;
}

export interface PollOption { id: string; label: string; votes: number; percent: number }
export interface PollView {
  id: string; ends_at: string; total_votes: number; is_ended: boolean;
  viewer_vote: string | null; options: PollOption[];
}

export interface PostMetrics {
  reply_count: number; repost_count: number; quote_count: number;
  like_count: number; bookmark_count: number; view_count: number;
}

export interface PostView {
  id: string; author: UserSummary; body: string; created_at: string;
  edited_at: string | null; edit_count: number; is_pinned: boolean;
  reply_scope: 'anyone' | 'following' | 'mentioned';
  in_reply_to_post_id: string | null; quoted_post_id: string | null; conversation_id: string | null;
  media: MediaView[]; poll: PollView | null; quoted_post: PostView | null;
  metrics: PostMetrics;
  viewer_state: { liked: boolean; reposted: boolean; bookmarked: boolean };
  reposter?: UserSummary | null;
}

export interface Page<T> { items: T[]; next_cursor: string | null }

export interface ProfileData {
  id: string; username: string; display_name: string; bio: string;
  location: string | null; website: string | null; birth_date?: string | null;
  joined_at: string; avatar_url: string | null; cover_url: string | null;
  is_protected: boolean;
  counts: { followers: number; following: number; posts: number };
  can_view_posts: boolean;
}

export interface ViewerState {
  following: 'none' | 'accepted' | 'pending'; follows_you: boolean;
  blocked: boolean; muted: boolean; is_self: boolean;
}

export interface NotificationItem {
  group_key: string; type: string; created_at: string; count: number;
  unread: boolean; latest_id: string; actors: UserSummary[];
  last_actor: UserSummary | null; post_id: string | null; post: PostView | null;
}

export interface ConversationItem {
  id: string; kind: 'direct' | 'group'; request_state: 'inbox' | 'request' | 'hidden';
  unread_count: number; last_message_at: string | null;
  last_message: { body: string; deleted: boolean; has_media: boolean; sender_id: string; created_at: string } | null;
  participants: UserSummary[]; title: string; avatar_url: string | null;
}

export interface ConversationView {
  conversation: {
    id: string; kind: 'direct' | 'group'; created_at: string; last_message_at: string | null;
    request_state: 'inbox' | 'request' | 'hidden'; unread_count: number;
    participants: (UserSummary & { request_state: string })[];
  };
  participants: (UserSummary & { role: string; request_state: string })[];
}

export interface MessageView {
  id: string; conversation_id: string; sender: UserSummary; body: string;
  media: { id: string; kind: string; url: string | null; thumb_url: string | null; width: number | null; height: number | null; blur_hash: string | null } | null;
  created_at: string; edited_at: string | null; deleted: boolean;
}

export interface MeData {
  user: {
    id: string; username: string; display_name: string; bio: string;
    location: string | null; website: string | null; birth_date: string | null;
    avatar_url: string | null; cover_url: string | null; is_protected: boolean;
    role: 'user' | 'moderator' | 'admin'; joined_at: string;
    email: string; email_verified: boolean; pending_email: string | null; has_password: boolean;
    counts: { followers: number; following: number; posts: number };
  };
  settings: {
    is_protected: boolean; dm_policy: 'everyone' | 'followers' | 'none';
    discoverable_by_email: boolean; send_read_receipts: boolean;
    theme: 'system' | 'light' | 'dark'; seed_color: 'jade' | 'clay' | 'amber' | 'plum' | 'slate';
    locale: 'en' | 'id'; text_scale: number;
    notifications: Record<string, boolean>;
  };
  counts: { followers: number; following: number; posts: number };
  topics: string[];
}

export interface TrendItem {
  tag: string; posts?: number; category?: string | null; trend?: string;
}

export interface SessionInfo {
  id: string; username: string; display_name: string; avatar_url: string | null;
  role: 'user' | 'moderator' | 'admin';
}

export interface ShellViewer extends SessionInfo { email: string }
