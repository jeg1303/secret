export interface User {
  _id: string;
  userId: string;        // unique public ID
  name: string;
  email?: string;        // only visible to self
  bio?: string;
  avatar?: string;
  createdAt: string;
  lastSeen?: string;
  isOnline?: boolean;
}

export interface AuthUser extends User {
  email: string;
  token: string;
  hideOnline?: boolean;
  hideReadReceipts?: boolean;
  moodEmoji?: string;
  moodText?: string;
  anthemTitle?: string;
  anthemSongId?: string;
  avatarFrame?: string;
  customRingtone?: string;
}

export interface FriendRequest {
  _id: string;
  from: User;
  to: string;
  status: 'pending' | 'accepted' | 'rejected';
  createdAt: string;
}

export interface Friendship {
  _id: string;
  users: [string, string];
  createdAt: string;
}

export interface Message {
  _id: string;
  conversationId: string;
  sender: string;
  content: string;
  type: 'text' | 'image' | 'file';
  fileUrl?: string;
  fileName?: string;
  replyTo?: Message | null;
  reactions: Reaction[];
  status: 'sent' | 'delivered' | 'seen';
  edited: boolean;
  deleted: boolean;
  isViewOnce?: boolean;
  meta?: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

export interface Reaction {
  emoji: string;
  userId: string;
}

export interface Conversation {
  _id: string;
  participants: User[];
  lastMessage?: Message;
  unreadCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Group {
  _id: string;
  name: string;
  avatar?: string;
  description?: string;
  createdBy: string;
  members: GroupMember[];
  lastMessage?: Message;
  unreadCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface GroupMember {
  user: User;
  role: 'admin' | 'member';
  joinedAt: string;
}

export type ActiveSection = 'chats' | 'status' | 'calls' | 'friends' | 'add-friend' | 'groups' | 'profile' | 'settings';

export interface StatusItem {
  _id: string;
  type: 'text' | 'image';
  text: string;
  mediaUrl: string;
  bgStyle: string;
  songId: string;
  songTitle: string;
  songUrl: string;
  viewsCount: number;
  viewedByMe: boolean;
  reactions?: { emoji: string; userId: string }[];
  createdAt: string;
  expiresAt: string;
}

export interface StatusGroup {
  user: { _id: string; name: string; userId: string; avatar: string };
  isMine: boolean;
  hasUnseen: boolean;
  items: StatusItem[];
}

export interface GroupPoll {
  _id: string;
  groupId: string;
  createdBy: string;
  creatorName: string;
  question: string;
  options: { label: string; count: number }[];
  totalVotes: number;
  myVote: number | null;
  createdAt: string;
}

export interface PublicProfile {
  _id: string;
  userId: string;
  name: string;
  bio: string;
  avatar: string;
  isOnline?: boolean;
  lastSeen?: string | null;
  createdAt: string;
  isFriend: boolean;
  isBlockedByMe: boolean;
  convId?: string | null;
  disappearHours?: number;
  sharedMediaCount: number;
  mutualGroups: { _id: string; name: string }[];
}

export interface CallLog {
  _id: string;
  convId?: string | null;
  callType: 'voice' | 'video';
  status: 'completed' | 'missed' | 'declined' | 'busy' | 'no-answer' | 'cancelled';
  duration: number;
  direction: 'outgoing' | 'incoming';
  startedAt: string;
  endedAt?: string;
  otherUser: {
    _id: string;
    name: string;
    userId: string;
    avatar?: string;
  };
}

export interface TypingUser {
  userId: string;
  conversationId: string;
}
