namespace PushpakClasses.Application.Features.Chat.Dtos;

public class ChatPeerDto
{
    public Guid Id { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? ProfileImageUrl { get; set; }
    public string Role { get; set; } = string.Empty;
}

public class ChatMemberDto
{
    public Guid UserId { get; set; }
    public string FullName { get; set; } = string.Empty;
    public string Email { get; set; } = string.Empty;
    public string? ProfileImageUrl { get; set; }
    public bool IsAdmin { get; set; }
    public DateTime JoinedAtUtc { get; set; }
}

public class ChatConversationDto
{
    public Guid Id { get; set; }
    public bool IsGroup { get; set; }
    public string Title { get; set; } = string.Empty;
    public string? AvatarUrl { get; set; }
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

public class ChatMessageDto
{
    public Guid Id { get; set; }
    public Guid ConversationId { get; set; }
    public Guid SenderId { get; set; }
    public string SenderName { get; set; } = string.Empty;
    public string? SenderAvatarUrl { get; set; }
    public string Content { get; set; } = string.Empty;
    public DateTime SentAtUtc { get; set; }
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
}
