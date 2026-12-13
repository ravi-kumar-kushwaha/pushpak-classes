using System.IO.Compression;
using System.Net;
using Microsoft.EntityFrameworkCore;
using PushpakClasses.Application.Common.Exceptions;
using PushpakClasses.Application.Common.Interfaces;
using PushpakClasses.Application.Features.Chat.Dtos;
using PushpakClasses.Domain.Entities;

namespace PushpakClasses.Infrastructure.Services;

public class ChatService : IChatService
{
    private const long MaxAttachmentBatchBytes = 15 * 1024 * 1024; // 15 MB per message batch
    private static readonly HashSet<string> BlockedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".exe", ".bat", ".cmd", ".com", ".msi", ".ps1", ".vbs", ".scr", ".pif", ".sh", ".dll"
    };
    private static readonly HashSet<string> ImageExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".gif", ".webp", ".bmp"
    };
    private static readonly HashSet<string> AudioExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".mp3", ".wav", ".ogg", ".m4a", ".aac", ".opus"
    };

    private readonly IPushpakClassesDbContext _context;
    private readonly ICurrentUserService _currentUserService;
    private readonly IChatRealtimeNotifier? _notifier;
    private readonly IChatPresenceTracker? _presenceTracker;

    public ChatService(
        IPushpakClassesDbContext context,
        ICurrentUserService currentUserService,
        IChatRealtimeNotifier? notifier = null,
        IChatPresenceTracker? presenceTracker = null)
    {
        _context = context;
        _currentUserService = currentUserService;
        _notifier = notifier;
        _presenceTracker = presenceTracker;
    }

    public async Task<List<ChatPeerDto>> GetPeersAsync(string? search = null, CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();

        var query = _context.Users
            .AsNoTracking()
            .Where(u => u.Id != userId && u.IsActive && u.IsApproved);

        if (!string.IsNullOrWhiteSpace(search))
        {
            var term = search.Trim().ToLower();
            query = query.Where(u =>
                u.FullName.ToLower().Contains(term) ||
                u.Email.ToLower().Contains(term));
        }

        return await query
            .OrderBy(u => u.FullName)
            .Take(100)
            .Select(u => new ChatPeerDto
            {
                Id = u.Id,
                FullName = u.FullName,
                Email = u.Email,
                ProfileImageUrl = u.ProfileImageUrl,
                Role = u.Role.ToString(),
                IsOnline = _presenceTracker != null && _presenceTracker.IsOnline(u.Id),
                LastSeenAtUtc = u.LastSeenAtUtc
            })
            .ToListAsync(cancellationToken);
    }

    public async Task<List<ChatConversationDto>> GetMyConversationsAsync(CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();

        var conversations = await _context.ChatConversations
            .AsNoTracking()
            .Where(c => c.Members.Any(m => m.UserId == userId))
            .Include(c => c.Members)
                .ThenInclude(m => m.User)
            .OrderByDescending(c => c.LastMessageAtUtc)
            .ToListAsync(cancellationToken);

        if (conversations.Count == 0)
        {
            return new List<ChatConversationDto>();
        }

        var convIds = conversations.Select(c => c.Id).ToList();

        var lastMessages = await _context.ChatMessages
            .AsNoTracking()
            .Where(m => convIds.Contains(m.ConversationId))
            .OrderByDescending(m => m.SentAtUtc)
            .Select(m => new
            {
                m.Id,
                m.ConversationId,
                m.SenderId,
                SenderName = m.Sender.FullName,
                m.Content,
                m.IsDeleted,
                m.SentAtUtc,
                FirstAttachment = m.Attachments
                    .OrderBy(a => a.CreatedAtUtc)
                    .Select(a => new { a.FileName, a.Kind, a.ItemCount })
                    .FirstOrDefault(),
                AttachmentCount = m.Attachments.Count
            })
            .ToListAsync(cancellationToken);

        var latestByConv = lastMessages
            .GroupBy(m => m.ConversationId)
            .ToDictionary(g => g.Key, g => g.First());

        var result = new List<ChatConversationDto>(conversations.Count);
        foreach (var conv in conversations)
        {
            var selfMember = conv.Members.First(m => m.UserId == userId);
            var lastRead = selfMember.LastReadAtUtc;
            var unreadCount = lastMessages.Count(m =>
                m.ConversationId == conv.Id &&
                m.SenderId != userId &&
                !m.IsDeleted &&
                (!lastRead.HasValue || m.SentAtUtc > lastRead.Value));

            latestByConv.TryGetValue(conv.Id, out var latestMsg);
            string? preview = latestMsg == null
                ? null
                : latestMsg.IsDeleted
                    ? "This message was deleted"
                    : latestMsg.Content;
            if (latestMsg != null && !latestMsg.IsDeleted && string.IsNullOrWhiteSpace(preview) && latestMsg.FirstAttachment != null)
            {
                preview = latestMsg.FirstAttachment.Kind switch
                {
                    "Image" => latestMsg.AttachmentCount > 1 ? $"Photo ({latestMsg.AttachmentCount} images)" : "Photo",
                    "Audio" => "Voice note",
                    "FolderArchive" => $"Folder: {latestMsg.FirstAttachment.FileName} ({latestMsg.FirstAttachment.ItemCount} files)",
                    _ => latestMsg.AttachmentCount > 1
                        ? $"{latestMsg.FirstAttachment.FileName} (+{latestMsg.AttachmentCount - 1} more)"
                        : latestMsg.FirstAttachment.FileName
                };
            }

            result.Add(MapToConversationDto(
                conv,
                userId,
                preview,
                latestMsg?.SenderName,
                latestMsg?.SentAtUtc ?? conv.LastMessageAtUtc,
                unreadCount));
        }

        return result;
    }

    public async Task<ChatConversationDto> GetOrCreateDirectConversationAsync(Guid targetUserId, CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();
        if (targetUserId == userId)
        {
            throw new AuthException("You cannot start a direct chat with yourself.", HttpStatusCode.BadRequest);
        }

        var targetUser = await _context.Users
            .AsNoTracking()
            .FirstOrDefaultAsync(u => u.Id == targetUserId && u.IsActive && u.IsApproved, cancellationToken);

        if (targetUser == null)
        {
            throw new AuthException("Selected student was not found or is not approved.", HttpStatusCode.NotFound);
        }

        var pairKey = BuildDirectPairKey(userId, targetUserId);
        var existing = await _context.ChatConversations
            .AsNoTracking()
            .Include(c => c.Members)
                .ThenInclude(m => m.User)
            .FirstOrDefaultAsync(c => c.DirectPairKey == pairKey, cancellationToken);

        if (existing != null)
        {
            var latestMsg = await _context.ChatMessages
                .AsNoTracking()
                .Where(m => m.ConversationId == existing.Id)
                .Include(m => m.Sender)
                .OrderByDescending(m => m.SentAtUtc)
                .FirstOrDefaultAsync(cancellationToken);

            var selfMember = existing.Members.FirstOrDefault(m => m.UserId == userId);
            var unreadCount = selfMember == null
                ? 0
                : await _context.ChatMessages
                    .AsNoTracking()
                    .CountAsync(m =>
                        m.ConversationId == existing.Id &&
                        m.SenderId != userId &&
                        (!selfMember.LastReadAtUtc.HasValue || m.SentAtUtc > selfMember.LastReadAtUtc.Value), cancellationToken);

            return MapToConversationDto(
                existing,
                userId,
                latestMsg?.Content,
                latestMsg?.Sender?.FullName,
                latestMsg?.SentAtUtc ?? existing.LastMessageAtUtc,
                unreadCount);
        }

        var now = DateTime.UtcNow;
        var conversation = new ChatConversation
        {
            Id = Guid.NewGuid(),
            IsGroup = false,
            DirectPairKey = pairKey,
            CreatedByUserId = userId,
            CreatedAtUtc = now,
            LastMessageAtUtc = now
        };

        await _context.ChatConversations.AddAsync(conversation, cancellationToken);
        await _context.ChatMembers.AddRangeAsync(new[]
        {
            new ChatMember { ConversationId = conversation.Id, UserId = userId, IsAdmin = false, JoinedAtUtc = now, LastReadAtUtc = now },
            new ChatMember { ConversationId = conversation.Id, UserId = targetUserId, IsAdmin = false, JoinedAtUtc = now, LastReadAtUtc = null }
        }, cancellationToken);

        await _context.SaveChangesAsync(cancellationToken);

        if (_notifier != null)
        {
            await _notifier.NotifyConversationUpdatedAsync(new[] { userId, targetUserId }, conversation.Id, cancellationToken);
        }

        var reloaded = await LoadConversationWithMembersAsync(conversation.Id, cancellationToken);
        return MapToConversationDto(reloaded, userId, null, null, reloaded.LastMessageAtUtc, 0);
    }

    public async Task<ChatConversationDto> CreateGroupConversationAsync(CreateGroupChatRequestDto request, CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();
        var title = request.Title.Trim();
        if (string.IsNullOrWhiteSpace(title))
        {
            throw new AuthException("Group name is required.", HttpStatusCode.BadRequest);
        }

        var distinctPeerIds = (request.MemberIds ?? new List<Guid>())
            .Where(id => id != Guid.Empty && id != userId)
            .Distinct()
            .ToList();

        var validPeerIds = await _context.Users
            .AsNoTracking()
            .Where(u => distinctPeerIds.Contains(u.Id) && u.IsActive && u.IsApproved)
            .Select(u => u.Id)
            .ToListAsync(cancellationToken);

        if (validPeerIds.Count == 0)
        {
            throw new AuthException("Please select at least one approved student for the group.", HttpStatusCode.BadRequest);
        }

        var now = DateTime.UtcNow;
        var conversation = new ChatConversation
        {
            Id = Guid.NewGuid(),
            Title = title,
            IsGroup = true,
            DirectPairKey = null,
            CreatedByUserId = userId,
            CreatedAtUtc = now,
            LastMessageAtUtc = now
        };

        var members = new List<ChatMember>
        {
            new() { ConversationId = conversation.Id, UserId = userId, IsAdmin = true, JoinedAtUtc = now, LastReadAtUtc = now }
        };
        members.AddRange(validPeerIds.Select(pid => new ChatMember
        {
            ConversationId = conversation.Id,
            UserId = pid,
            IsAdmin = false,
            JoinedAtUtc = now,
            LastReadAtUtc = null
        }));

        await _context.ChatConversations.AddAsync(conversation, cancellationToken);
        await _context.ChatMembers.AddRangeAsync(members, cancellationToken);
        await _context.SaveChangesAsync(cancellationToken);

        if (_notifier != null)
        {
            var allUserIds = members.Select(m => m.UserId).ToList();
            await _notifier.NotifyConversationUpdatedAsync(allUserIds, conversation.Id, cancellationToken);
        }

        var reloaded = await LoadConversationWithMembersAsync(conversation.Id, cancellationToken);
        return MapToConversationDto(reloaded, userId, null, null, reloaded.LastMessageAtUtc, 0);
    }

    public async Task<ChatConversationDto> UpdateGroupTitleAsync(
        Guid conversationId,
        UpdateGroupTitleRequestDto request,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();
        var title = (request.Title ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(title) || title.Length > 120)
        {
            throw new AuthException("Group name must be between 1 and 120 characters.", HttpStatusCode.BadRequest);
        }

        var conversation = await _context.ChatConversations
            .Include(c => c.Members)
            .FirstOrDefaultAsync(c => c.Id == conversationId, cancellationToken)
            ?? throw new AuthException("Conversation not found.", HttpStatusCode.NotFound);

        if (!conversation.IsGroup)
        {
            throw new AuthException("Only group names can be updated.", HttpStatusCode.BadRequest);
        }

        if (!conversation.Members.Any(m => m.UserId == userId))
        {
            throw new AuthException("You are not a member of this group.", HttpStatusCode.Forbidden);
        }

        conversation.Title = title;
        await _context.SaveChangesAsync(cancellationToken);

        if (_notifier != null)
        {
            var memberIds = conversation.Members.Select(m => m.UserId).ToList();
            await _notifier.NotifyConversationUpdatedAsync(memberIds, conversationId, cancellationToken);
        }

        var reloaded = await LoadConversationWithMembersAsync(conversationId, cancellationToken);
        return MapToConversationDto(reloaded, userId, null, null, reloaded.LastMessageAtUtc, 0);
    }

    public async Task<ChatConversationDto> AddGroupMembersAsync(Guid conversationId, AddGroupMembersRequestDto request, CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();

        var conversation = await _context.ChatConversations
            .Include(c => c.Members)
            .FirstOrDefaultAsync(c => c.Id == conversationId, cancellationToken);

        if (conversation == null)
        {
            throw new AuthException("Conversation not found.", HttpStatusCode.NotFound);
        }

        if (!conversation.IsGroup)
        {
            throw new AuthException("Members can only be added to group chats.", HttpStatusCode.BadRequest);
        }

        if (!conversation.Members.Any(m => m.UserId == userId))
        {
            throw new AuthException("You are not a member of this group.", HttpStatusCode.Forbidden);
        }

        var existingIds = conversation.Members.Select(m => m.UserId).ToHashSet();
        var candidateIds = (request.UserIds ?? new List<Guid>())
            .Where(id => id != Guid.Empty && !existingIds.Contains(id))
            .Distinct()
            .ToList();

        var validNewUserIds = await _context.Users
            .AsNoTracking()
            .Where(u => candidateIds.Contains(u.Id) && u.IsActive && u.IsApproved)
            .Select(u => u.Id)
            .ToListAsync(cancellationToken);

        if (validNewUserIds.Count == 0)
        {
            throw new AuthException("No eligible new approved students were selected.", HttpStatusCode.BadRequest);
        }

        var now = DateTime.UtcNow;
        var newMembers = validNewUserIds.Select(uid => new ChatMember
        {
            ConversationId = conversation.Id,
            UserId = uid,
            IsAdmin = false,
            JoinedAtUtc = now,
            LastReadAtUtc = null
        }).ToList();

        await _context.ChatMembers.AddRangeAsync(newMembers, cancellationToken);
        await _context.SaveChangesAsync(cancellationToken);

        var reloaded = await LoadConversationWithMembersAsync(conversation.Id, cancellationToken);
        if (_notifier != null)
        {
            var allUserIds = reloaded.Members.Select(m => m.UserId).ToList();
            await _notifier.NotifyConversationUpdatedAsync(allUserIds, conversation.Id, cancellationToken);
        }

        return MapToConversationDto(reloaded, userId, null, null, reloaded.LastMessageAtUtc, 0);
    }

    public async Task LeaveGroupAsync(Guid conversationId, CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();

        var conversation = await _context.ChatConversations
            .Include(c => c.Members)
            .FirstOrDefaultAsync(c => c.Id == conversationId, cancellationToken);

        if (conversation == null)
        {
            throw new AuthException("Conversation not found.", HttpStatusCode.NotFound);
        }

        if (!conversation.IsGroup)
        {
            throw new AuthException("You can only leave group chats.", HttpStatusCode.BadRequest);
        }

        var member = conversation.Members.FirstOrDefault(m => m.UserId == userId);
        if (member == null)
        {
            throw new AuthException("You are not a member of this group.", HttpStatusCode.Forbidden);
        }

        _context.ChatMembers.Remove(member);
        var remainingIds = conversation.Members.Where(m => m.UserId != userId).Select(m => m.UserId).ToList();

        if (remainingIds.Count == 0)
        {
            _context.ChatConversations.Remove(conversation);
        }

        await _context.SaveChangesAsync(cancellationToken);

        if (_notifier != null)
        {
            var notifyIds = remainingIds.Append(userId).Distinct().ToList();
            await _notifier.NotifyConversationUpdatedAsync(notifyIds, conversationId, cancellationToken);
        }
    }

    public async Task<List<ChatMessageDto>> GetMessagesAsync(
        Guid conversationId,
        int take = 60,
        DateTime? beforeUtc = null,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();
        var member = await RequireMembershipAsync(conversationId, userId, cancellationToken);

        var boundedTake = Math.Clamp(take, 1, 100);
        var query = _context.ChatMessages
            .AsNoTracking()
            .Where(m => m.ConversationId == conversationId);

        if (beforeUtc.HasValue)
        {
            query = query.Where(m => m.SentAtUtc < beforeUtc.Value);
        }

        var messages = await query
            .OrderByDescending(m => m.SentAtUtc)
            .Take(boundedTake)
            .Include(m => m.Sender)
            .Include(m => m.Attachments)
            .Include(m => m.Reactions)
                .ThenInclude(r => r.User)
            .Include(m => m.ReplyToMessage)
                .ThenInclude(rm => rm!.Sender)
            .Include(m => m.ReplyToMessage)
                .ThenInclude(rm => rm!.Attachments)
            .ToListAsync(cancellationToken);

        var msgIds = messages.Select(m => m.Id).ToList();
        var starredIds = msgIds.Count == 0
            ? new HashSet<Guid>()
            : (await _context.ChatStarredMessages
                .AsNoTracking()
                .Where(s => s.UserId == userId && msgIds.Contains(s.MessageId))
                .Select(s => s.MessageId)
                .ToListAsync(cancellationToken))
                .ToHashSet();

        var now = DateTime.UtcNow;
        member.LastReadAtUtc = now;
        await _context.SaveChangesAsync(cancellationToken);

        if (_notifier != null)
        {
            var recipientIds = await _context.ChatMembers
                .AsNoTracking()
                .Where(m => m.ConversationId == conversationId && m.UserId != userId)
                .Select(m => m.UserId)
                .ToListAsync(cancellationToken);

            if (recipientIds.Count > 0)
            {
                await _notifier.NotifyConversationReadAsync(recipientIds, conversationId, userId, now, cancellationToken);
            }
        }

        messages.Reverse();
        return messages.Select(m => MapMessageToDto(m, starredIds.Contains(m.Id))).ToList();
    }

    public async Task<ChatMessageDto> SendMessageAsync(
        Guid conversationId,
        SendMessageRequestDto request,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();
        var member = await RequireMembershipAsync(conversationId, userId, cancellationToken);

        var content = (request.Content ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(content))
        {
            throw new AuthException("Message content cannot be empty.", HttpStatusCode.BadRequest);
        }

        if (content.Length > 2000)
        {
            throw new AuthException("Message content cannot exceed 2000 characters.", HttpStatusCode.BadRequest);
        }

        await ValidateReplyTargetAsync(conversationId, request.ReplyToMessageId, cancellationToken);

        return await PersistAndBroadcastMessageAsync(
            conversationId,
            userId,
            member,
            content,
            new List<ChatAttachment>(),
            request.ReplyToMessageId,
            false,
            cancellationToken);
    }

    public async Task<ChatMessageDto> SendAttachmentsAsync(
        Guid conversationId,
        string? caption,
        IReadOnlyList<ChatUploadItem> files,
        bool asFolderArchive = false,
        string? folderName = null,
        Guid? replyToMessageId = null,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();
        var member = await RequireMembershipAsync(conversationId, userId, cancellationToken);

        if (files == null || files.Count == 0)
        {
            throw new AuthException("Please choose at least one file, image, or folder to share.", HttpStatusCode.BadRequest);
        }

        var trimmedCaption = (caption ?? string.Empty).Trim();
        if (trimmedCaption.Length > 2000)
        {
            throw new AuthException("Message caption cannot exceed 2000 characters.", HttpStatusCode.BadRequest);
        }

        await ValidateReplyTargetAsync(conversationId, replyToMessageId, cancellationToken);

        long totalBytes = 0;
        var validated = new List<ChatUploadItem>(files.Count);
        foreach (var file in files)
        {
            if (file.Data == null || file.Data.Length == 0)
            {
                continue;
            }

            var safeFileName = SanitizeFileName(file.FileName);
            var ext = Path.GetExtension(safeFileName);
            if (!string.IsNullOrEmpty(ext) && BlockedExtensions.Contains(ext))
            {
                throw new AuthException($"Executable file type '{ext}' is not allowed in chat.", HttpStatusCode.BadRequest);
            }

            totalBytes += file.Data.Length;
            if (totalBytes > MaxAttachmentBatchBytes)
            {
                throw new AuthException("Total shared upload size cannot exceed 15 MB per message.", HttpStatusCode.BadRequest);
            }

            validated.Add(new ChatUploadItem
            {
                FileName = safeFileName,
                RelativePath = SanitizeRelativePath(file.RelativePath, safeFileName),
                ContentType = string.IsNullOrWhiteSpace(file.ContentType) ? "application/octet-stream" : file.ContentType.Trim(),
                Data = file.Data
            });
        }

        if (validated.Count == 0)
        {
            throw new AuthException("Uploaded files or folder cannot be empty.", HttpStatusCode.BadRequest);
        }

        var now = DateTime.UtcNow;
        var attachments = new List<ChatAttachment>();

        if (asFolderArchive)
        {
            var resolvedFolder = string.IsNullOrWhiteSpace(folderName)
                ? InferFolderName(validated[0].RelativePath)
                : SanitizeFileName(folderName);

            using var archiveStream = new MemoryStream();
            using (var zip = new ZipArchive(archiveStream, ZipArchiveMode.Create, leaveOpen: true))
            {
                var usedPaths = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
                foreach (var item in validated)
                {
                    var entryPath = EnsureUniqueEntryPath(item.RelativePath, usedPaths);
                    var entry = zip.CreateEntry(entryPath, CompressionLevel.Optimal);
                    await using var entryStream = entry.Open();
                    await entryStream.WriteAsync(item.Data, cancellationToken);
                }
            }

            var zipBytes = archiveStream.ToArray();
            if (zipBytes.Length > MaxAttachmentBatchBytes)
            {
                throw new AuthException("Compressed folder exceeds the 15 MB chat attachment limit.", HttpStatusCode.BadRequest);
            }

            attachments.Add(new ChatAttachment
            {
                Id = Guid.NewGuid(),
                ConversationId = conversationId,
                FileName = $"{resolvedFolder}.zip",
                ContentType = "application/zip",
                SizeBytes = zipBytes.Length,
                Kind = "FolderArchive",
                ItemCount = validated.Count,
                Data = zipBytes,
                CreatedAtUtc = now
            });
        }
        else
        {
            foreach (var item in validated)
            {
                var ext = Path.GetExtension(item.FileName);
                var isImage = item.ContentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase)
                    || (!string.IsNullOrEmpty(ext) && ImageExtensions.Contains(ext));
                var isAudio = !isImage && (item.ContentType.StartsWith("audio/", StringComparison.OrdinalIgnoreCase)
                    || (!item.ContentType.StartsWith("video/", StringComparison.OrdinalIgnoreCase)
                        && !string.IsNullOrEmpty(ext) && AudioExtensions.Contains(ext)));

                attachments.Add(new ChatAttachment
                {
                    Id = Guid.NewGuid(),
                    ConversationId = conversationId,
                    FileName = item.FileName,
                    ContentType = item.ContentType,
                    SizeBytes = item.Data.Length,
                    Kind = isImage ? "Image" : isAudio ? "Audio" : "File",
                    ItemCount = 1,
                    Data = item.Data,
                    CreatedAtUtc = now.AddTicks(attachments.Count)
                });
            }
        }

        return await PersistAndBroadcastMessageAsync(
            conversationId,
            userId,
            member,
            trimmedCaption,
            attachments,
            replyToMessageId,
            false,
            cancellationToken);
    }

    public async Task<ChatMessageDto> EditMessageAsync(
        Guid messageId,
        EditMessageRequestDto request,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();
        var message = await _context.ChatMessages
            .FirstOrDefaultAsync(m => m.Id == messageId, cancellationToken)
            ?? throw new AuthException("Message not found.", HttpStatusCode.NotFound);

        await RequireMembershipAsync(message.ConversationId, userId, cancellationToken);

        if (message.SenderId != userId)
        {
            throw new AuthException("You can only edit your own messages.", HttpStatusCode.Forbidden);
        }

        if (message.IsDeleted)
        {
            throw new AuthException("Deleted messages cannot be edited.", HttpStatusCode.BadRequest);
        }

        var content = (request.Content ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(content) || content.Length > 2000)
        {
            throw new AuthException("Message content must be between 1 and 2000 characters.", HttpStatusCode.BadRequest);
        }

        message.Content = content;
        message.EditedAtUtc = DateTime.UtcNow;
        await _context.SaveChangesAsync(cancellationToken);

        var dto = await LoadMessageDtoAsync(message.Id, userId, cancellationToken);
        await BroadcastMessageUpdateAsync(message.ConversationId, dto, alsoUpdateConversationList: true, cancellationToken);
        return dto;
    }

    public async Task<ChatMessageDto> DeleteMessageAsync(
        Guid messageId,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();
        var message = await _context.ChatMessages
            .Include(m => m.Attachments)
            .Include(m => m.Reactions)
            .FirstOrDefaultAsync(m => m.Id == messageId, cancellationToken)
            ?? throw new AuthException("Message not found.", HttpStatusCode.NotFound);

        await RequireMembershipAsync(message.ConversationId, userId, cancellationToken);

        if (message.SenderId != userId)
        {
            throw new AuthException("You can only delete your own messages.", HttpStatusCode.Forbidden);
        }

        if (!message.IsDeleted)
        {
            message.IsDeleted = true;
            message.DeletedAtUtc = DateTime.UtcNow;
            message.Content = string.Empty;

            if (message.Attachments.Count > 0)
            {
                _context.ChatAttachments.RemoveRange(message.Attachments);
            }
            if (message.Reactions.Count > 0)
            {
                _context.ChatMessageReactions.RemoveRange(message.Reactions);
            }

            await _context.SaveChangesAsync(cancellationToken);
        }

        var dto = await LoadMessageDtoAsync(message.Id, userId, cancellationToken);
        await BroadcastMessageUpdateAsync(message.ConversationId, dto, alsoUpdateConversationList: true, cancellationToken);
        return dto;
    }

    public async Task<ChatMessageDto> ReactToMessageAsync(
        Guid messageId,
        ReactMessageRequestDto request,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();
        var message = await _context.ChatMessages
            .AsNoTracking()
            .FirstOrDefaultAsync(m => m.Id == messageId, cancellationToken)
            ?? throw new AuthException("Message not found.", HttpStatusCode.NotFound);

        await RequireMembershipAsync(message.ConversationId, userId, cancellationToken);

        if (message.IsDeleted)
        {
            throw new AuthException("Cannot react to a deleted message.", HttpStatusCode.BadRequest);
        }

        var emoji = (request.Emoji ?? string.Empty).Trim();
        if (string.IsNullOrWhiteSpace(emoji) || emoji.Length > 16)
        {
            throw new AuthException("Invalid reaction emoji.", HttpStatusCode.BadRequest);
        }

        var existing = await _context.ChatMessageReactions
            .FirstOrDefaultAsync(r => r.MessageId == messageId && r.UserId == userId, cancellationToken);

        if (existing != null)
        {
            if (string.Equals(existing.Emoji, emoji, StringComparison.Ordinal))
            {
                _context.ChatMessageReactions.Remove(existing);
            }
            else
            {
                existing.Emoji = emoji;
                existing.CreatedAtUtc = DateTime.UtcNow;
            }
        }
        else
        {
            await _context.ChatMessageReactions.AddAsync(new ChatMessageReaction
            {
                Id = Guid.NewGuid(),
                MessageId = messageId,
                UserId = userId,
                Emoji = emoji,
                CreatedAtUtc = DateTime.UtcNow
            }, cancellationToken);
        }

        await _context.SaveChangesAsync(cancellationToken);

        var dto = await LoadMessageDtoAsync(messageId, userId, cancellationToken);
        await BroadcastMessageUpdateAsync(message.ConversationId, dto, alsoUpdateConversationList: false, cancellationToken);
        return dto;
    }

    public async Task<ToggleStarResponseDto> ToggleStarMessageAsync(
        Guid messageId,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();
        var message = await _context.ChatMessages
            .AsNoTracking()
            .FirstOrDefaultAsync(m => m.Id == messageId, cancellationToken)
            ?? throw new AuthException("Message not found.", HttpStatusCode.NotFound);

        await RequireMembershipAsync(message.ConversationId, userId, cancellationToken);

        if (message.IsDeleted)
        {
            throw new AuthException("Deleted messages cannot be starred.", HttpStatusCode.BadRequest);
        }

        var existing = await _context.ChatStarredMessages
            .FirstOrDefaultAsync(s => s.UserId == userId && s.MessageId == messageId, cancellationToken);

        bool isStarred;
        if (existing != null)
        {
            _context.ChatStarredMessages.Remove(existing);
            isStarred = false;
        }
        else
        {
            await _context.ChatStarredMessages.AddAsync(new ChatStarredMessage
            {
                UserId = userId,
                MessageId = messageId,
                StarredAtUtc = DateTime.UtcNow
            }, cancellationToken);
            isStarred = true;
        }

        await _context.SaveChangesAsync(cancellationToken);
        return new ToggleStarResponseDto { MessageId = messageId, IsStarred = isStarred };
    }

    public async Task<List<ChatMessageDto>> ForwardMessageAsync(
        Guid messageId,
        ForwardMessageRequestDto request,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();
        var source = await _context.ChatMessages
            .AsNoTracking()
            .Include(m => m.Attachments)
            .FirstOrDefaultAsync(m => m.Id == messageId, cancellationToken)
            ?? throw new AuthException("Message not found.", HttpStatusCode.NotFound);

        await RequireMembershipAsync(source.ConversationId, userId, cancellationToken);

        if (source.IsDeleted)
        {
            throw new AuthException("Deleted messages cannot be forwarded.", HttpStatusCode.BadRequest);
        }

        var targetIds = (request.TargetConversationIds ?? new List<Guid>())
            .Where(id => id != Guid.Empty)
            .Distinct()
            .ToList();

        if (targetIds.Count == 0 || targetIds.Count > 20)
        {
            throw new AuthException("Select between 1 and 20 conversations to forward to.", HttpStatusCode.BadRequest);
        }

        var memberships = new List<(Guid ConversationId, ChatMember Member)>(targetIds.Count);
        foreach (var targetId in targetIds)
        {
            var targetMember = await RequireMembershipAsync(targetId, userId, cancellationToken);
            memberships.Add((targetId, targetMember));
        }

        var createdMessages = new List<ChatMessageDto>(memberships.Count);
        var now = DateTime.UtcNow;
        foreach (var (targetId, targetMember) in memberships)
        {
            var clonedAttachments = source.Attachments
                .OrderBy(a => a.CreatedAtUtc)
                .Select((a, idx) => new ChatAttachment
                {
                    Id = Guid.NewGuid(),
                    ConversationId = targetId,
                    FileName = a.FileName,
                    ContentType = a.ContentType,
                    SizeBytes = a.SizeBytes,
                    Kind = a.Kind,
                    ItemCount = a.ItemCount,
                    Data = a.Data,
                    CreatedAtUtc = now.AddTicks(idx)
                })
                .ToList();

            var sent = await PersistAndBroadcastMessageAsync(
                targetId,
                userId,
                targetMember,
                source.Content,
                clonedAttachments,
                replyToMessageId: null,
                isForwarded: true,
                cancellationToken);
            createdMessages.Add(sent);
        }

        return createdMessages;
    }

    public async Task<(byte[] Data, string ContentType, string FileName)?> DownloadAttachmentAsync(
        Guid attachmentId,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();

        var meta = await _context.ChatAttachments
            .AsNoTracking()
            .Where(a => a.Id == attachmentId)
            .Select(a => new { a.ConversationId })
            .FirstOrDefaultAsync(cancellationToken);

        if (meta == null)
        {
            return null;
        }

        await RequireMembershipAsync(meta.ConversationId, userId, cancellationToken);

        var attachment = await _context.ChatAttachments
            .AsNoTracking()
            .Where(a => a.Id == attachmentId)
            .Select(a => new { a.Data, a.ContentType, a.FileName })
            .FirstOrDefaultAsync(cancellationToken);

        return attachment == null ? null : (attachment.Data, attachment.ContentType, attachment.FileName);
    }

    private async Task ValidateReplyTargetAsync(Guid conversationId, Guid? replyToMessageId, CancellationToken cancellationToken)
    {
        if (!replyToMessageId.HasValue || replyToMessageId.Value == Guid.Empty) return;

        var existsInConversation = await _context.ChatMessages
            .AsNoTracking()
            .AnyAsync(m => m.Id == replyToMessageId.Value && m.ConversationId == conversationId, cancellationToken);

        if (!existsInConversation)
        {
            throw new AuthException("Replied message was not found in this conversation.", HttpStatusCode.BadRequest);
        }
    }

    private async Task<ChatMessageDto> PersistAndBroadcastMessageAsync(
        Guid conversationId,
        Guid userId,
        ChatMember member,
        string content,
        List<ChatAttachment> attachments,
        Guid? replyToMessageId,
        bool isForwarded,
        CancellationToken cancellationToken)
    {
        var now = DateTime.UtcNow;
        var message = new ChatMessage
        {
            Id = Guid.NewGuid(),
            ConversationId = conversationId,
            SenderId = userId,
            Content = content,
            SentAtUtc = now,
            ReplyToMessageId = replyToMessageId,
            IsForwarded = isForwarded
        };

        foreach (var att in attachments)
        {
            att.MessageId = message.Id;
            att.ConversationId = conversationId;
        }

        var conversation = await _context.ChatConversations
            .FirstOrDefaultAsync(c => c.Id == conversationId, cancellationToken)
            ?? throw new AuthException("Conversation not found.", HttpStatusCode.NotFound);

        conversation.LastMessageAtUtc = now;
        member.LastReadAtUtc = now;

        await _context.ChatMessages.AddAsync(message, cancellationToken);
        if (attachments.Count > 0)
        {
            await _context.ChatAttachments.AddRangeAsync(attachments, cancellationToken);
        }
        await _context.SaveChangesAsync(cancellationToken);

        var dto = await LoadMessageDtoAsync(message.Id, userId, cancellationToken);

        if (_notifier != null)
        {
            var recipientIds = await _context.ChatMembers
                .AsNoTracking()
                .Where(m => m.ConversationId == conversationId)
                .Select(m => m.UserId)
                .ToListAsync(cancellationToken);

            await _notifier.NotifyMessageAsync(recipientIds, dto, cancellationToken);
        }

        return dto;
    }

    public async Task MarkConversationReadAsync(Guid conversationId, CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();
        var member = await RequireMembershipAsync(conversationId, userId, cancellationToken);
        var now = DateTime.UtcNow;
        member.LastReadAtUtc = now;
        await _context.SaveChangesAsync(cancellationToken);

        if (_notifier != null)
        {
            var recipientIds = await _context.ChatMembers
                .AsNoTracking()
                .Where(m => m.ConversationId == conversationId && m.UserId != userId)
                .Select(m => m.UserId)
                .ToListAsync(cancellationToken);

            if (recipientIds.Count > 0)
            {
                await _notifier.NotifyConversationReadAsync(recipientIds, conversationId, userId, now, cancellationToken);
            }
        }
    }

    private async Task<ChatMessageDto> LoadMessageDtoAsync(Guid messageId, Guid currentUserId, CancellationToken cancellationToken)
    {
        var message = await _context.ChatMessages
            .AsNoTracking()
            .Include(m => m.Sender)
            .Include(m => m.Attachments)
            .Include(m => m.Reactions)
                .ThenInclude(r => r.User)
            .Include(m => m.ReplyToMessage)
                .ThenInclude(rm => rm!.Sender)
            .Include(m => m.ReplyToMessage)
                .ThenInclude(rm => rm!.Attachments)
            .FirstAsync(m => m.Id == messageId, cancellationToken);

        var isStarred = await _context.ChatStarredMessages
            .AsNoTracking()
            .AnyAsync(s => s.UserId == currentUserId && s.MessageId == messageId, cancellationToken);

        return MapMessageToDto(message, isStarred);
    }

    private async Task BroadcastMessageUpdateAsync(
        Guid conversationId,
        ChatMessageDto message,
        bool alsoUpdateConversationList,
        CancellationToken cancellationToken)
    {
        if (_notifier == null) return;

        var recipientIds = await _context.ChatMembers
            .AsNoTracking()
            .Where(m => m.ConversationId == conversationId)
            .Select(m => m.UserId)
            .ToListAsync(cancellationToken);

        if (recipientIds.Count == 0) return;

        var broadcastDto = new ChatMessageDto
        {
            Id = message.Id,
            ConversationId = message.ConversationId,
            SenderId = message.SenderId,
            SenderName = message.SenderName,
            SenderAvatarUrl = message.SenderAvatarUrl,
            Content = message.Content,
            SentAtUtc = message.SentAtUtc,
            IsEdited = message.IsEdited,
            EditedAtUtc = message.EditedAtUtc,
            IsDeleted = message.IsDeleted,
            IsForwarded = message.IsForwarded,
            IsStarred = false,
            ReplyTo = message.ReplyTo,
            Reactions = message.Reactions,
            Attachments = message.Attachments
        };

        await _notifier.NotifyMessageUpdatedAsync(recipientIds, broadcastDto, cancellationToken);
        if (alsoUpdateConversationList)
        {
            await _notifier.NotifyConversationUpdatedAsync(recipientIds, conversationId, cancellationToken);
        }
    }

    private static ChatMessageDto MapMessageToDto(ChatMessage m, bool isStarred)
    {
        ChatReplyPreviewDto? replyPreview = null;
        if (m.ReplyToMessage != null)
        {
            var rm = m.ReplyToMessage;
            var firstAtt = rm.Attachments?.OrderBy(a => a.CreatedAtUtc).FirstOrDefault();
            var snippet = rm.IsDeleted
                ? "This message was deleted"
                : !string.IsNullOrWhiteSpace(rm.Content)
                    ? (rm.Content.Length > 120 ? rm.Content[..120] + "..." : rm.Content)
                    : firstAtt?.Kind switch
                    {
                        "Image" => "Photo",
                        "Audio" => "Voice note",
                        "FolderArchive" => $"Folder: {firstAtt.FileName}",
                        _ => firstAtt?.FileName ?? string.Empty
                    };

            replyPreview = new ChatReplyPreviewDto
            {
                MessageId = rm.Id,
                SenderName = rm.Sender?.FullName ?? "Student",
                ContentSnippet = snippet,
                AttachmentKind = rm.IsDeleted ? null : firstAtt?.Kind,
                IsDeleted = rm.IsDeleted
            };
        }

        return new ChatMessageDto
        {
            Id = m.Id,
            ConversationId = m.ConversationId,
            SenderId = m.SenderId,
            SenderName = m.Sender != null ? m.Sender.FullName : "Student",
            SenderAvatarUrl = m.Sender != null ? m.Sender.ProfileImageUrl : null,
            Content = m.IsDeleted ? string.Empty : m.Content,
            SentAtUtc = m.SentAtUtc,
            IsEdited = m.EditedAtUtc.HasValue,
            EditedAtUtc = m.EditedAtUtc,
            IsDeleted = m.IsDeleted,
            IsForwarded = m.IsForwarded,
            IsStarred = isStarred,
            ReplyTo = replyPreview,
            Reactions = m.IsDeleted
                ? new List<ChatReactionDto>()
                : m.Reactions
                    .OrderBy(r => r.CreatedAtUtc)
                    .Select(r => new ChatReactionDto
                    {
                        UserId = r.UserId,
                        UserName = r.User != null ? r.User.FullName : "Student",
                        Emoji = r.Emoji
                    })
                    .ToList(),
            Attachments = m.IsDeleted
                ? new List<ChatAttachmentDto>()
                : m.Attachments
                    .OrderBy(a => a.CreatedAtUtc)
                    .Select(a => new ChatAttachmentDto
                    {
                        Id = a.Id,
                        FileName = a.FileName,
                        ContentType = a.ContentType,
                        SizeBytes = a.SizeBytes,
                        Kind = a.Kind,
                        ItemCount = a.ItemCount
                    })
                    .ToList()
        };
    }

    public async Task<ChatConversationDto> UploadGroupAvatarAsync(
        Guid conversationId,
        Stream fileStream,
        string fileName,
        string contentType,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();
        var conversation = await _context.ChatConversations
            .Include(c => c.Members)
            .FirstOrDefaultAsync(c => c.Id == conversationId, cancellationToken)
            ?? throw new AuthException("Conversation not found.", HttpStatusCode.NotFound);

        if (!conversation.IsGroup)
        {
            throw new AuthException("Profile photo can only be set on group chats.", HttpStatusCode.BadRequest);
        }

        if (!conversation.Members.Any(m => m.UserId == userId))
        {
            throw new AuthException("You are not a member of this group.", HttpStatusCode.Forbidden);
        }

        var (bytes, normalizedContentType, _) = await LocalFileStorageService.ValidateAndReadProfileImageAsync(
            fileStream,
            fileName,
            contentType,
            cancellationToken);

        var now = DateTime.UtcNow;
        var existingPhoto = await _context.ChatGroupPhotos
            .FirstOrDefaultAsync(p => p.ConversationId == conversationId, cancellationToken);

        if (existingPhoto == null)
        {
            await _context.ChatGroupPhotos.AddAsync(new ChatGroupPhoto
            {
                ConversationId = conversationId,
                ContentType = normalizedContentType,
                Data = bytes,
                UpdatedAtUtc = now
            }, cancellationToken);
        }
        else
        {
            existingPhoto.ContentType = normalizedContentType;
            existingPhoto.Data = bytes;
            existingPhoto.UpdatedAtUtc = now;
        }

        conversation.AvatarUrl = $"/api/chat/conversations/{conversationId}/avatar?v={now.Ticks}";
        await _context.SaveChangesAsync(cancellationToken);

        if (_notifier != null)
        {
            var memberIds = conversation.Members.Select(m => m.UserId).ToList();
            await _notifier.NotifyConversationUpdatedAsync(memberIds, conversationId, cancellationToken);
        }

        var reloaded = await LoadConversationWithMembersAsync(conversationId, cancellationToken);
        return MapToConversationDto(reloaded, userId, null, null, reloaded.LastMessageAtUtc, 0);
    }

    public async Task<(byte[] Data, string ContentType)?> GetGroupAvatarAsync(
        Guid conversationId,
        CancellationToken cancellationToken = default)
    {
        var photo = await _context.ChatGroupPhotos
            .AsNoTracking()
            .Where(p => p.ConversationId == conversationId)
            .Select(p => new { p.Data, p.ContentType })
            .FirstOrDefaultAsync(cancellationToken);

        return photo == null ? null : (photo.Data, photo.ContentType);
    }

    public async Task<ChatConversationDto> RemoveGroupAvatarAsync(
        Guid conversationId,
        CancellationToken cancellationToken = default)
    {
        var userId = RequireCurrentUserId();
        var conversation = await _context.ChatConversations
            .Include(c => c.Members)
            .FirstOrDefaultAsync(c => c.Id == conversationId, cancellationToken)
            ?? throw new AuthException("Conversation not found.", HttpStatusCode.NotFound);

        if (!conversation.IsGroup)
        {
            throw new AuthException("Profile photo can only be removed from group chats.", HttpStatusCode.BadRequest);
        }

        if (!conversation.Members.Any(m => m.UserId == userId))
        {
            throw new AuthException("You are not a member of this group.", HttpStatusCode.Forbidden);
        }

        var existingPhoto = await _context.ChatGroupPhotos
            .FirstOrDefaultAsync(p => p.ConversationId == conversationId, cancellationToken);
        if (existingPhoto != null)
        {
            _context.ChatGroupPhotos.Remove(existingPhoto);
        }

        conversation.AvatarUrl = null;
        await _context.SaveChangesAsync(cancellationToken);

        if (_notifier != null)
        {
            var memberIds = conversation.Members.Select(m => m.UserId).ToList();
            await _notifier.NotifyConversationUpdatedAsync(memberIds, conversationId, cancellationToken);
        }

        var reloaded = await LoadConversationWithMembersAsync(conversationId, cancellationToken);
        return MapToConversationDto(reloaded, userId, null, null, reloaded.LastMessageAtUtc, 0);
    }

    private Guid RequireCurrentUserId()
    {
        var userId = _currentUserService.UserId ?? Guid.Empty;
        if (userId == Guid.Empty)
        {
            throw new AuthException("User must be authenticated.", HttpStatusCode.Unauthorized);
        }
        return userId;
    }

    private async Task<ChatMember> RequireMembershipAsync(Guid conversationId, Guid userId, CancellationToken cancellationToken)
    {
        var member = await _context.ChatMembers
            .FirstOrDefaultAsync(m => m.ConversationId == conversationId && m.UserId == userId, cancellationToken);

        if (member == null)
        {
            throw new AuthException("You do not have access to this conversation.", HttpStatusCode.Forbidden);
        }

        return member;
    }

    private async Task<ChatConversation> LoadConversationWithMembersAsync(Guid conversationId, CancellationToken cancellationToken)
    {
        return await _context.ChatConversations
            .AsNoTracking()
            .Include(c => c.Members)
                .ThenInclude(m => m.User)
            .FirstAsync(c => c.Id == conversationId, cancellationToken);
    }

    private static string BuildDirectPairKey(Guid a, Guid b)
    {
        var sa = a.ToString("N");
        var sb = b.ToString("N");
        return string.CompareOrdinal(sa, sb) < 0 ? $"{sa}:{sb}" : $"{sb}:{sa}";
    }

    private static string SanitizeFileName(string? name)
    {
        var baseName = Path.GetFileName((name ?? string.Empty).Trim());
        if (string.IsNullOrWhiteSpace(baseName)) return "attachment";
        var cleaned = string.Join("_", baseName.Split(Path.GetInvalidFileNameChars(), StringSplitOptions.RemoveEmptyEntries));
        return string.IsNullOrWhiteSpace(cleaned) ? "attachment" : cleaned;
    }

    private static string SanitizeRelativePath(string? relativePath, string fallbackFileName)
    {
        if (string.IsNullOrWhiteSpace(relativePath)) return fallbackFileName;
        var segments = relativePath
            .Replace('\\', '/')
            .Split('/', StringSplitOptions.RemoveEmptyEntries)
            .Where(s => s != "." && s != "..")
            .Select(SanitizeFileName)
            .Where(s => !string.IsNullOrWhiteSpace(s))
            .ToArray();
        return segments.Length == 0 ? fallbackFileName : string.Join('/', segments);
    }

    private static string InferFolderName(string sanitizedRelativePath)
    {
        var idx = sanitizedRelativePath.IndexOf('/');
        return idx > 0 ? sanitizedRelativePath[..idx] : "SharedFolder";
    }

    private static string EnsureUniqueEntryPath(string path, HashSet<string> usedPaths)
    {
        if (usedPaths.Add(path)) return path;
        var dir = Path.GetDirectoryName(path)?.Replace('\\', '/');
        var fileNoExt = Path.GetFileNameWithoutExtension(path);
        var ext = Path.GetExtension(path);
        var counter = 1;
        while (true)
        {
            var candidateName = $"{fileNoExt}_{counter}{ext}";
            var candidate = string.IsNullOrEmpty(dir) ? candidateName : $"{dir}/{candidateName}";
            if (usedPaths.Add(candidate)) return candidate;
            counter++;
        }
    }

    private ChatConversationDto MapToConversationDto(
        ChatConversation conv,
        Guid currentUserId,
        string? lastMessagePreview,
        string? lastMessageSenderName,
        DateTime lastMessageAtUtc,
        int unreadCount)
    {
        var otherMembers = conv.Members.Where(m => m.UserId != currentUserId).ToList();
        var otherUser = !conv.IsGroup
            ? otherMembers.FirstOrDefault()?.User
            : null;

        DateTime? allOthersReadUpToUtc = null;
        if (otherMembers.Count > 0 && otherMembers.All(m => m.LastReadAtUtc.HasValue))
        {
            allOthersReadUpToUtc = otherMembers.Min(m => m.LastReadAtUtc!.Value);
        }

        var title = conv.IsGroup
            ? (conv.Title ?? "Study Group")
            : (otherUser?.FullName ?? "Student");

        return new ChatConversationDto
        {
            Id = conv.Id,
            IsGroup = conv.IsGroup,
            Title = title,
            AvatarUrl = conv.IsGroup ? conv.AvatarUrl : otherUser?.ProfileImageUrl,
            PeerUserId = otherUser?.Id,
            IsPeerOnline = otherUser != null && (_presenceTracker?.IsOnline(otherUser.Id) == true),
            PeerLastSeenAtUtc = otherUser?.LastSeenAtUtc,
            AllOthersReadUpToUtc = allOthersReadUpToUtc,
            MemberCount = conv.Members.Count,
            LastMessagePreview = lastMessagePreview,
            LastMessageSenderName = lastMessageSenderName,
            LastMessageAtUtc = lastMessageAtUtc,
            UnreadCount = unreadCount,
            Members = conv.Members
                .Where(m => m.User != null)
                .OrderByDescending(m => m.IsAdmin)
                .ThenBy(m => m.User.FullName)
                .Select(m => new ChatMemberDto
                {
                    UserId = m.UserId,
                    FullName = m.User.FullName,
                    Email = m.User.Email,
                    ProfileImageUrl = m.User.ProfileImageUrl,
                    IsAdmin = m.IsAdmin,
                    IsOnline = _presenceTracker?.IsOnline(m.UserId) == true,
                    LastSeenAtUtc = m.User.LastSeenAtUtc,
                    JoinedAtUtc = m.JoinedAtUtc,
                    LastReadAtUtc = m.LastReadAtUtc
                })
                .ToList()
        };
    }
}
