namespace PushpakClasses.Application.Features.Chat.Dtos;

public class ChatPeerDto
{
    public Guid Id { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? ProfileImageUrl { get; set; }
    public string Role { get; set; } = string.Empty;
    public bool IsOnline { get; set; }
    public DateTime? LastSeenAtUtc { get; set; }
}

public class ChatMemberDto
{
    public Guid UserId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? ProfileImageUrl { get; set; }
    public bool IsAdmin { get; set; }
    public bool IsOnline { get; set; }
    public DateTime? LastSeenAtUtc { get; set; }
    public DateTime JoinedAtUtc { get; set; }
    public DateTime? LastReadAtUtc { get; set; }
}

public class ChatConversationDto
{
    public Guid Id { get; set; }
    public bool IsGroup { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? AvatarUrl { get; set; }
    public Guid? PeerUserId { get; set; }
    public bool IsPeerOnline { get; set; }
    public DateTime? PeerLastSeenAtUtc { get; set; }
    public DateTime? AllOthersReadUpToUtc { get; set; }
    public int MemberCount { get; set; }
    public string? LastMessagePreview { get; set; }
    public string? LastMessageSenderName { get; set; }
    public DateTime LastMessageAtUtc { get; set; }
    public int UnreadCount { get; set; }
    public List<ChatMemberDto> Members { get; set; } = new();
}

public class ChatAttachmentDto
{
    public Guid Id { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public string Kind { get; set; } = "File"; // Image, File, FolderArchive
    public int ItemCount { get; set; } = 1;
}

public class ChatUploadItem
{
    public string FileName { get; set; } = string.Empty;
    public string RelativePath { get; set; } = string.Empty;
    public string ContentType { get; set; } = "application/octet-stream";
    public byte[] Data { get; set; } = Array.Empty<byte>();
}

public class ChatReplyPreviewDto
{
    public Guid MessageId { get; set; }
    public string SenderName { get; set; } = string.Empty;
    public string ContentSnippet { get; set; } = string.Empty;
    public string? AttachmentKind { get; set; }
    public bool IsDeleted { get; set; }
}

public class ChatReactionDto
{
    public Guid UserId { get; set; }
    public string UserName { get; set; } = string.Empty;
    public string Emoji { get; set; } = string.Empty;
}

public class ChatMessageDto
{
    public Guid Id { get; set; }
    public Guid ConversationId { get; set; }
    public Guid SenderId { get; set; }
    public string SenderName { get; set; } = string.Empty;
    public string? SenderAvatarUrl { get; set; }
    public string Content { get; set; } = string.Empty;
    public DateTime SentAtUtc { get; set; }
    public bool IsEdited { get; set; }
    public DateTime? EditedAtUtc { get; set; }
    public bool IsDeleted { get; set; }
    public bool IsForwarded { get; set; }
    public bool IsStarred { get; set; }
    public ChatReplyPreviewDto? ReplyTo { get; set; }
    public List<ChatReactionDto> Reactions { get; set; } = new();
    public List<ChatAttachmentDto> Attachments { get; set; } = new();
}

public class CreateDirectChatRequestDto
{
    public Guid TargetUserId { get; set; }
}

public class CreateGroupChatRequestDto
{
    public string Title { get; set; } = string.Empty;
    public List<Guid> MemberIds { get; set; } = new();
}

public class AddGroupMembersRequestDto
{
    public List<Guid> UserIds { get; set; } = new();
}

public class SendMessageRequestDto
{
    public string Content { get; set; } = string.Empty;
    public Guid? ReplyToMessageId { get; set; }
}

public class EditMessageRequestDto
{
    public string Content { get; set; } = string.Empty;
}

public class ReactMessageRequestDto
{
    public string Emoji { get; set; } = string.Empty;
}

public class ForwardMessageRequestDto
{
    public List<Guid> TargetConversationIds { get; set; } = new();
}

public class UpdateGroupTitleRequestDto
{
    public string Title { get; set; } = string.Empty;
}

public class ToggleStarResponseDto
{
    public Guid MessageId { get; set; }
    public bool IsStarred { get; set; }
}
