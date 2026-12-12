using PushpakClasses.Application.Features.Chat.Dtos;

namespace PushpakClasses.Application.Common.Interfaces;

public interface IChatRealtimeNotifier
{
    Task NotifyMessageAsync(IReadOnlyCollection<Guid> recipientUserIds, ChatMessageDto message, CancellationToken cancellationToken = default);
    Task NotifyConversationUpdatedAsync(IReadOnlyCollection<Guid> recipientUserIds, Guid conversationId, CancellationToken cancellationToken = default);
}
