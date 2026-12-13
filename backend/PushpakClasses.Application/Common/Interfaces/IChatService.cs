using PushpakClasses.Application.Features.Chat.Dtos;

namespace PushpakClasses.Application.Common.Interfaces;

public interface IChatService
{
    Task<List<ChatPeerDto>> GetPeersAsync(string? search = null, CancellationToken cancellationToken = default);
    Task<List<ChatConversationDto>> GetMyConversationsAsync(CancellationToken cancellationToken = default);
    Task<ChatConversationDto> GetOrCreateDirectConversationAsync(Guid targetUserId, CancellationToken cancellationToken = default);
    Task<ChatConversationDto> CreateGroupConversationAsync(CreateGroupChatRequestDto request, CancellationToken cancellationToken = default);
    Task<ChatConversationDto> UpdateGroupTitleAsync(Guid conversationId, UpdateGroupTitleRequestDto request, CancellationToken cancellationToken = default);
    Task<ChatConversationDto> AddGroupMembersAsync(Guid conversationId, AddGroupMembersRequestDto request, CancellationToken cancellationToken = default);
    Task<ChatConversationDto> UploadGroupAvatarAsync(Guid conversationId, Stream fileStream, string fileName, string contentType, CancellationToken cancellationToken = default);
    Task<(byte[] Data, string ContentType)?> GetGroupAvatarAsync(Guid conversationId, CancellationToken cancellationToken = default);
    Task<ChatConversationDto> RemoveGroupAvatarAsync(Guid conversationId, CancellationToken cancellationToken = default);
    Task LeaveGroupAsync(Guid conversationId, CancellationToken cancellationToken = default);
    Task<List<ChatMessageDto>> GetMessagesAsync(Guid conversationId, int take = 60, DateTime? beforeUtc = null, CancellationToken cancellationToken = default);
    Task<ChatMessageDto> SendMessageAsync(Guid conversationId, SendMessageRequestDto request, CancellationToken cancellationToken = default);
    Task<ChatMessageDto> SendAttachmentsAsync(Guid conversationId, string? caption, IReadOnlyList<ChatUploadItem> files, bool asFolderArchive = false, string? folderName = null, Guid? replyToMessageId = null, CancellationToken cancellationToken = default);
    Task<ChatMessageDto> EditMessageAsync(Guid messageId, EditMessageRequestDto request, CancellationToken cancellationToken = default);
    Task<ChatMessageDto> DeleteMessageAsync(Guid messageId, CancellationToken cancellationToken = default);
    Task<ChatMessageDto> ReactToMessageAsync(Guid messageId, ReactMessageRequestDto request, CancellationToken cancellationToken = default);
    Task<ToggleStarResponseDto> ToggleStarMessageAsync(Guid messageId, CancellationToken cancellationToken = default);
    Task<List<ChatMessageDto>> ForwardMessageAsync(Guid messageId, ForwardMessageRequestDto request, CancellationToken cancellationToken = default);
    Task<(byte[] Data, string ContentType, string FileName)?> DownloadAttachmentAsync(Guid attachmentId, CancellationToken cancellationToken = default);
    Task MarkConversationReadAsync(Guid conversationId, CancellationToken cancellationToken = default);
}
