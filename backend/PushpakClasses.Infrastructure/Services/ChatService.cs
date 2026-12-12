using System.Net;
using Microsoft.EntityFrameworkCore;
using PushpakClasses.Application.Common.Exceptions;
using PushpakClasses.Application.Common.Interfaces;
using PushpakClasses.Application.Features.Chat.Dtos;
using PushpakClasses.Domain.Entities;

namespace PushpakClasses.Infrastructure.Services;

public class ChatService : IChatService
{
    private readonly IPushpakClassesDbContext _context;
    private readonly ICurrentUserService _currentUserService;
    private readonly IChatRealtimeNotifier? _notifier;

    public ChatService(
        IPushpakClassesDbContext context,
        ICurrentUserService currentUserService)
        : this(context, currentUserService, null)
    {
    }

    public ChatService(
        IPushpakClassesDbContext context,
        ICurrentUserService currentUserService,
        IChatRealtimeNotifier? notifier)
    {
        _context = context;
        _currentUserService = currentUserService;
        _notifier = notifier;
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
                Role = u.Role.ToString()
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
            .Include(m => m.Sender)
            .OrderByDescending(m => m.SentAtUtc)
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
                (!lastRead.HasValue || m.SentAtUtc > lastRead.Value));

            latestByConv.TryGetValue(conv.Id, out var latestMsg);
            result.Add(MapToConversationDto(conv, userId, latestMsg, unreadCount));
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

            return MapToConversationDto(existing, userId, latestMsg, unreadCount);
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
        return MapToConversationDto(reloaded, userId, null, 0);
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
        return MapToConversationDto(reloaded, userId, null, 0);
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

        return MapToConversationDto(reloaded, userId, null, 0);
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
            .Include(m => m.Sender)
            .OrderByDescending(m => m.SentAtUtc)
            .Take(boundedTake)
            .ToListAsync(cancellationToken);

        member.LastReadAtUtc = DateTime.UtcNow;
        await _context.SaveChangesAsync(cancellationToken);

        messages.Reverse();
        return messages.Select(MapToMessageDto).ToList();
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

        var now = DateTime.UtcNow;
        var message = new ChatMessage
        {
            Id = Guid.NewGuid(),
            ConversationId = conversationId,
            SenderId = userId,
            Content = content,
            SentAtUtc = now
        };

        var conversation = await _context.ChatConversations
            .FirstOrDefaultAsync(c => c.Id == conversationId, cancellationToken)
            ?? throw new AuthException("Conversation not found.", HttpStatusCode.NotFound);

        conversation.LastMessageAtUtc = now;
        member.LastReadAtUtc = now;

        await _context.ChatMessages.AddAsync(message, cancellationToken);
        await _context.SaveChangesAsync(cancellationToken);

        var sender = await _context.Users
            .AsNoTracking()
            .Where(u => u.Id == userId)
            .Select(u => new { u.FullName, u.ProfileImageUrl })
            .FirstOrDefaultAsync(cancellationToken);

        var dto = new ChatMessageDto
        {
            Id = message.Id,
            ConversationId = message.ConversationId,
            SenderId = message.SenderId,
            SenderName = sender?.FullName ?? "Student",
            SenderAvatarUrl = sender?.ProfileImageUrl,
            Content = message.Content,
            SentAtUtc = message.SentAtUtc
        };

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
        member.LastReadAtUtc = DateTime.UtcNow;
        await _context.SaveChangesAsync(cancellationToken);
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

    private static ChatConversationDto MapToConversationDto(
        ChatConversation conv,
        Guid currentUserId,
        ChatMessage? latestMsg,
        int unreadCount)
    {
        var otherMember = !conv.IsGroup
            ? conv.Members.FirstOrDefault(m => m.UserId != currentUserId)?.User
            : null;

        var title = conv.IsGroup
            ? (conv.Title ?? "Study Group")
            : (otherMember?.FullName ?? "Student");

        return new ChatConversationDto
        {
            Id = conv.Id,
            IsGroup = conv.IsGroup,
            Title = title,
            AvatarUrl = conv.IsGroup ? null : otherMember?.ProfileImageUrl,
            MemberCount = conv.Members.Count,
            LastMessagePreview = latestMsg?.Content,
            LastMessageSenderName = latestMsg?.Sender?.FullName,
            LastMessageAtUtc = latestMsg?.SentAtUtc ?? conv.LastMessageAtUtc,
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
                    JoinedAtUtc = m.JoinedAtUtc
                })
                .ToList()
        };
    }

    private static ChatMessageDto MapToMessageDto(ChatMessage m) => new()
    {
        Id = m.Id,
        ConversationId = m.ConversationId,
        SenderId = m.SenderId,
        SenderName = m.Sender?.FullName ?? "Student",
        SenderAvatarUrl = m.Sender?.ProfileImageUrl,
        Content = m.Content,
        SentAtUtc = m.SentAtUtc
    };
}
