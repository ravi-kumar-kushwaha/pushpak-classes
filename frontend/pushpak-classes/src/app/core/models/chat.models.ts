export interface ChatPeerDto {
  id: string;
  fullName: string;
  email: string;
  profileImageUrl?: string | null;
  role: string;
  isOnline?: boolean;
  lastSeenAtUtc?: string | null;
}

export interface ChatMemberDto {
  userId: string;
  fullName: string;
  email: string;
  profileImageUrl?: string | null;
  isAdmin: boolean;
  isOnline?: boolean;
  lastSeenAtUtc?: string | null;
  joinedAtUtc: string;
  lastReadAtUtc?: string | null;
}

export interface ChatConversationDto {
  id: string;
  isGroup: boolean;
  title: string;
  avatarUrl?: string | null;
  peerUserId?: string | null;
  isPeerOnline?: boolean;
  peerLastSeenAtUtc?: string | null;
  allOthersReadUpToUtc?: string | null;
  memberCount: number;
  lastMessagePreview?: string | null;
  lastMessageSenderName?: string | null;
  lastMessageAtUtc: string;
  unreadCount: number;
  members: ChatMemberDto[];
}

export interface ChatAttachmentDto {
  id: string;
  fileName: string;
  contentType: string;
  sizeBytes: number;
  kind: 'Image' | 'File' | 'FolderArchive' | 'Audio' | string;
  itemCount: number;
}

export interface ChatReplyPreviewDto {
  messageId: string;
  senderName: string;
  contentSnippet: string;
  attachmentKind?: string | null;
  isDeleted?: boolean;
}

export interface ChatReactionDto {
  userId: string;
  userName: string;
  emoji: string;
}

export interface ChatMessageDto {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl?: string | null;
  content: string;
  sentAtUtc: string;
  isEdited?: boolean;
  editedAtUtc?: string | null;
  isDeleted?: boolean;
  isForwarded?: boolean;
  isStarred?: boolean;
  replyTo?: ChatReplyPreviewDto | null;
  reactions?: ChatReactionDto[];
  attachments?: ChatAttachmentDto[];
}

export interface CreateGroupChatRequestDto {
  title: string;
  memberIds: string[];
}

export interface TypingEventDto {
  conversationId: string;
  userId: string;
  userName: string;
}

export interface PresenceEventDto {
  userId: string;
  isOnline: boolean;
  lastSeenAtUtc?: string | null;
}

export interface ConversationReadEventDto {
  conversationId: string;
  readerUserId: string;
  readAtUtc: string;
}
