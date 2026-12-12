namespace PushpakClasses.Domain.Entities;

/// <summary>
/// Stores a user's uploaded profile photo in SQL Server so avatars persist across container restarts.
/// </summary>
public class UserProfilePhoto
{
    public Guid UserId { get; set; }
    public string ContentType { get; set; } = string.Empty;
    public byte[] Data { get; set; } = Array.Empty<byte>();
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;

    public User User { get; set; } = null!;
}
