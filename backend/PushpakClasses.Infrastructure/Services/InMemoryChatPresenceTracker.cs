using System.Collections.Concurrent;
using PushpakClasses.Application.Common.Interfaces;

namespace PushpakClasses.Infrastructure.Services;

public class InMemoryChatPresenceTracker : IChatPresenceTracker
{
    private readonly ConcurrentDictionary<Guid, HashSet<string>> _connections = new();

    public bool AddConnection(Guid userId, string connectionId)
    {
        if (userId == Guid.Empty || string.IsNullOrWhiteSpace(connectionId)) return false;

        var becameOnline = false;
        _connections.AddOrUpdate(
            userId,
            _ =>
            {
                becameOnline = true;
                return new HashSet<string>(StringComparer.Ordinal) { connectionId };
            },
            (_, set) =>
            {
                lock (set)
                {
                    if (set.Count == 0) becameOnline = true;
                    set.Add(connectionId);
                }
                return set;
            });

        return becameOnline;
    }

    public bool RemoveConnection(Guid userId, string connectionId)
    {
        if (userId == Guid.Empty || string.IsNullOrWhiteSpace(connectionId)) return false;
        if (!_connections.TryGetValue(userId, out var set)) return false;

        lock (set)
        {
            set.Remove(connectionId);
            if (set.Count == 0)
            {
                _connections.TryRemove(userId, out _);
                return true;
            }
        }

        return false;
    }

    public bool IsOnline(Guid userId)
    {
        if (userId == Guid.Empty) return false;
        if (!_connections.TryGetValue(userId, out var set)) return false;
        lock (set)
        {
            return set.Count > 0;
        }
    }
}
