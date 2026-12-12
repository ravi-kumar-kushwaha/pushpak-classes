namespace PushpakClasses.Domain.Entities;

/// <summary>
/// Persists study group profile photos in SQL Server across container restarts.
/// </summary>
public class ChatGroupPhoto
{
    public Guid ConversationId { get; set; }
    public string ContentType { get; set; } = string.Empty;
    public byte[] Data { get; set; } = Array.Empty<byte>();
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;

    public ChatConversation Conversation { get; set; } = null!;
}
