using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using PushpakClasses.Application.Common.Interfaces;

namespace PushpakClasses.Api.Hubs;

[Authorize]
public class ChatHub : Hub
{
    private readonly IPushpakClassesDbContext _context;
    private readonly IChatPresenceTracker _presenceTracker;

    public ChatHub(IPushpakClassesDbContext context, IChatPresenceTracker presenceTracker)
    {
        _context = context;
        _presenceTracker = presenceTracker;
    }

    public static string UserGroup(Guid userId) => $"user:{userId:N}";
    public static string ConversationGroup(Guid conversationId) => $"conv:{conversationId:N}";

    public override async Task OnConnectedAsync()
    {
        var userId = GetUserId();
        if (userId != Guid.Empty)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, UserGroup(userId));

            var conversationIds = await _context.ChatMembers
                .AsNoTracking()
                .Where(m => m.UserId == userId)
                .Select(m => m.ConversationId)
                .ToListAsync();

            foreach (var convId in conversationIds)
            {
                await Groups.AddToGroupAsync(Context.ConnectionId, ConversationGroup(convId));
            }

            if (_presenceTracker.AddConnection(userId, Context.ConnectionId))
            {
                await Clients.Others.SendAsync("PresenceChanged", new
                {
                    userId,
                    isOnline = true,
                    lastSeenAtUtc = (DateTime?)null
                });
            }
        }

        await base.OnConnectedAsync();
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        var userId = GetUserId();
        if (userId != Guid.Empty && _presenceTracker.RemoveConnection(userId, Context.ConnectionId))
        {
            var now = DateTime.UtcNow;
            try
            {
                var user = await _context.Users.FirstOrDefaultAsync(u => u.Id == userId);
                if (user != null)
                {
                    user.LastSeenAtUtc = now;
                    await _context.SaveChangesAsync();
                }
            }
            catch
            {
                // Non-fatal: presence disconnect tracking
            }

            await Clients.Others.SendAsync("PresenceChanged", new
            {
                userId,
                isOnline = false,
                lastSeenAtUtc = (DateTime?)now
            });
        }

        await base.OnDisconnectedAsync(exception);
    }

    public async Task JoinConversation(Guid conversationId)
    {
        var userId = GetUserId();
        if (userId == Guid.Empty) return;

        var isMember = await _context.ChatMembers
            .AsNoTracking()
            .AnyAsync(m => m.ConversationId == conversationId && m.UserId == userId);

        if (isMember)
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, ConversationGroup(conversationId));
        }
    }

    public async Task SendTyping(Guid conversationId)
    {
        var userId = GetUserId();
        if (userId == Guid.Empty) return;

        var memberInfo = await _context.ChatMembers
            .AsNoTracking()
            .Where(m => m.ConversationId == conversationId && m.UserId == userId)
            .Select(m => m.User.FullName)
            .FirstOrDefaultAsync();

        if (memberInfo == null) return;

        await Clients.OthersInGroup(ConversationGroup(conversationId))
            .SendAsync("UserTyping", new
            {
                conversationId,
                userId,
                userName = memberInfo
            });
    }

    private Guid GetUserId()
    {
        var raw = Context.User?.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? Context.User?.FindFirstValue("sub");
        return Guid.TryParse(raw, out var id) ? id : Guid.Empty;
    }
}
