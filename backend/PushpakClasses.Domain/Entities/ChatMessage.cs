namespace PushpakClasses.Domain.Entities;

public class ChatMessage
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid ConversationId { get; set; }
    public Guid SenderId { get; set; }
    public string Content { get; set; } = string.Empty;
    public DateTime SentAtUtc { get; set; } = DateTime.UtcNow;

    public ChatConversation Conversation { get; set; } = null!;
    public User Sender { get; set; } = null!;
    public ICollection<ChatAttachment> Attachments { get; set; } = new List<ChatAttachment>();
}
