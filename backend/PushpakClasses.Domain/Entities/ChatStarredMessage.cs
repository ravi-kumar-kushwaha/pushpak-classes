namespace PushpakClasses.Domain.Entities;

public class ChatStarredMessage
{
    public Guid UserId { get; set; }
    public Guid MessageId { get; set; }
    public DateTime StarredAtUtc { get; set; } = DateTime.UtcNow;

    public User User { get; set; } = null!;
    public ChatMessage Message { get; set; } = null!;
}
