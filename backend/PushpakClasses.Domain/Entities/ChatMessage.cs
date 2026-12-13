namespace PushpakClasses.Domain.Entities;

public class ChatMessage
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ConversationId { get; set; }
    public Guid SenderId { get; set; }
    public string Content { get; set; } = string.Empty;
    public DateTime SentAtUtc { get; set; } = DateTime.UtcNow;
    public Guid? ReplyToMessageId { get; set; }
    public DateTime? EditedAtUtc { get; set; }
    public bool IsDeleted { get; set; } = false;
    public DateTime? DeletedAtUtc { get; set; }
    public bool IsForwarded { get; set; } = false;

    public ChatConversation Conversation { get; set; } = null!;
    public User Sender { get; set; } = null!;
    public ChatMessage? ReplyToMessage { get; set; }
    public ICollection<ChatAttachment> Attachments { get; set; } = new List<ChatAttachment>();
    public ICollection<ChatMessageReaction> Reactions { get; set; } = new List<ChatMessageReaction>();
    public ICollection<ChatStarredMessage> StarredByUsers { get; set; } = new List<ChatStarredMessage>();
}
