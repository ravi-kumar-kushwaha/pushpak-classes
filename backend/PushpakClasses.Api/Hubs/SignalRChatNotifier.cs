using Microsoft.AspNetCore.SignalR;
using PushpakClasses.Application.Common.Interfaces;
using PushpakClasses.Application.Features.Chat.Dtos;

namespace PushpakClasses.Api.Hubs;

public class SignalRChatNotifier : IChatRealtimeNotifier
{
    private readonly IHubContext<ChatHub> _hubContext;

    public SignalRChatNotifier(IHubContext<ChatHub> hubContext)
    {
        _hubContext = hubContext;
    }

    public async Task NotifyMessageAsync(
        IReadOnlyCollection<Guid> recipientUserIds,
        ChatMessageDto message,
        CancellationToken cancellationToken = default)
    {
        var groups = recipientUserIds.Distinct().Select(ChatHub.UserGroup).ToList();
        if (groups.Count == 0) return;

        await _hubContext.Clients.Groups(groups).SendAsync("ReceiveMessage", message, cancellationToken);
    }

    public async Task NotifyMessageUpdatedAsync(
        IReadOnlyCollection<Guid> recipientUserIds,
        ChatMessageDto message,
        CancellationToken cancellationToken = default)
    {
        var groups = recipientUserIds.Distinct().Select(ChatHub.UserGroup).ToList();
        if (groups.Count == 0) return;

        await _hubContext.Clients.Groups(groups).SendAsync("MessageUpdated", message, cancellationToken);
    }

    public async Task NotifyConversationUpdatedAsync(
        IReadOnlyCollection<Guid> recipientUserIds,
        Guid conversationId,
        CancellationToken cancellationToken = default)
    {
        var groups = recipientUserIds.Distinct().Select(ChatHub.UserGroup).ToList();
        if (groups.Count == 0) return;

        await _hubContext.Clients.Groups(groups).SendAsync("ConversationUpdated", new { conversationId }, cancellationToken);
    }

    public async Task NotifyConversationReadAsync(
        IReadOnlyCollection<Guid> recipientUserIds,
        Guid conversationId,
        Guid readerUserId,
        DateTime readAtUtc,
        CancellationToken cancellationToken = default)
    {
        var groups = recipientUserIds.Distinct().Select(ChatHub.UserGroup).ToList();
        if (groups.Count == 0) return;

        await _hubContext.Clients.Groups(groups).SendAsync(
            "ConversationRead",
            new { conversationId, readerUserId, readAtUtc },
            cancellationToken);
    }
}
