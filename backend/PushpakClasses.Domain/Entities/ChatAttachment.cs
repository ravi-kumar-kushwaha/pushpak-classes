namespace PushpakClasses.Domain.Entities;

public class ChatAttachment
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid MessageId { get; set; }
    public Guid ConversationId { get; set; }
    public string FileName { get; set; } = string.Empty;
    public string ContentType { get; set; } = string.Empty;
    public long SizeBytes { get; set; }
    public string Kind { get; set; } = "File"; // Image, File, FolderArchive
    public int ItemCount { get; set; } = 1;
    public byte[] Data { get; set; } = Array.Empty<byte>();
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;

    public ChatMessage Message { get; set; } = null!;
}
