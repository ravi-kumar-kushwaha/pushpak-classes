namespace PushpakClasses.Domain.Entities;

public class ChatMember
{
    public Guid ConversationId { get; set; }
    public Guid UserId { get; set; }
    public bool IsAdmin { get; set; }
    public DateTime JoinedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? LastReadAtUtc { get; set; }

    public ChatConversation Conversation { get; set; } = null!;
    public User User { get; set; } = null!;
}
