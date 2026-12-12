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

    public ChatHub(IPushpakClassesDbContext context)
    {
        _context = context;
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
        }

        await base.OnConnectedAsync();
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
