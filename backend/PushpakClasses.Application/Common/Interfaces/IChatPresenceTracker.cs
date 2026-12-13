namespace PushpakClasses.Application.Common.Interfaces;

public interface IChatPresenceTracker
{
    bool AddConnection(Guid userId, string connectionId);
    bool RemoveConnection(Guid userId, string connectionId);
    bool IsOnline(Guid userId);
}
