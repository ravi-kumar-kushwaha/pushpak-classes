export interface ChatPeerDto {
  id: string;
  fullName: string;
  email: string;
  profileImageUrl?: string | null;
  role: string;
}

export interface ChatMemberDto {
  userId: string;
  fullName: string;
  email: string;
  profileImageUrl?: string | null;
  isAdmin: boolean;
  joinedAtUtc: string;
}

export interface ChatConversationDto {
  id: string;
  isGroup: boolean;
  title: string;
  avatarUrl?: string | null;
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
  kind: 'Image' | 'File' | 'FolderArchive' | string;
  itemCount: number;
}

export interface ChatMessageDto {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  senderAvatarUrl?: string | null;
  content: string;
  sentAtUtc: string;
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
