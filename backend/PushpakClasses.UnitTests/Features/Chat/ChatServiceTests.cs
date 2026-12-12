using System.Net;
using FluentAssertions;
using Microsoft.EntityFrameworkCore;
using Moq;
using PushpakClasses.Application.Common.Exceptions;
using PushpakClasses.Application.Common.Interfaces;
using PushpakClasses.Application.Features.Chat.Dtos;
using PushpakClasses.Domain.Entities;
using PushpakClasses.Domain.Enums;
using PushpakClasses.Infrastructure.Persistence;
using PushpakClasses.Infrastructure.Services;
using Xunit;

namespace PushpakClasses.UnitTests.Features.Chat;

public class ChatServiceTests
{
    private readonly Guid _aliceId = Guid.NewGuid();
    private readonly Guid _bobId = Guid.NewGuid();
    private readonly Guid _charlieId = Guid.NewGuid();
    private readonly Guid _unapprovedId = Guid.NewGuid();
    private readonly Mock<ICurrentUserService> _currentUserMock = new();
    private readonly Mock<IChatRealtimeNotifier> _notifierMock = new();

    public ChatServiceTests()
    {
        _currentUserMock.Setup(u => u.UserId).Returns(_aliceId);
        _currentUserMock.Setup(u => u.Role).Returns("User");
    }

    private PushpakClassesDbContext CreateDbContext()
    {
        var options = new DbContextOptionsBuilder<PushpakClassesDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new PushpakClassesDbContext(options);
    }

    private async Task SeedUsersAsync(PushpakClassesDbContext context)
    {
        await context.Users.AddRangeAsync(
            new User { Id = _aliceId, FullName = "Alice Sharma", Email = "alice@test.com", Role = UserRole.User, IsActive = true, IsApproved = true },
            new User { Id = _bobId, FullName = "Bob Verma", Email = "bob@test.com", Role = UserRole.User, IsActive = true, IsApproved = true },
            new User { Id = _charlieId, FullName = "Charlie Patel", Email = "charlie@test.com", Role = UserRole.User, IsActive = true, IsApproved = true },
            new User { Id = _unapprovedId, FullName = "Pending Student", Email = "pending@test.com", Role = UserRole.User, IsActive = true, IsApproved = false }
        );
        await context.SaveChangesAsync();
    }

    [Fact]
    public async Task GetPeersAsync_ReturnsApprovedActivePeersExcludingSelf()
    {
        using var context = CreateDbContext();
        await SeedUsersAsync(context);
        var service = new ChatService(context, _currentUserMock.Object, _notifierMock.Object);

        var allPeers = await service.GetPeersAsync();
        allPeers.Should().HaveCount(2);
        allPeers.Select(p => p.Id).Should().Contain(new[] { _bobId, _charlieId });

        var searchBob = await service.GetPeersAsync("bob");
        searchBob.Should().ContainSingle(p => p.Id == _bobId);
    }

    [Fact]
    public async Task GetOrCreateDirectConversationAsync_IsIdempotentBetweenTwoStudents()
    {
        using var context = CreateDbContext();
        await SeedUsersAsync(context);
        var service = new ChatService(context, _currentUserMock.Object, _notifierMock.Object);

        var first = await service.GetOrCreateDirectConversationAsync(_bobId);
        first.IsGroup.Should().BeFalse();
        first.Title.Should().Be("Bob Verma");
        first.MemberCount.Should().Be(2);

        _currentUserMock.Setup(u => u.UserId).Returns(_bobId);
        var second = await service.GetOrCreateDirectConversationAsync(_aliceId);

        second.Id.Should().Be(first.Id);
        second.Title.Should().Be("Alice Sharma");
        (await context.ChatConversations.CountAsync()).Should().Be(1);
    }

    [Fact]
    public async Task CreateGroupAndAddMembers_AddsCreatorAsAdminAndPermitsNewMembers()
    {
        using var context = CreateDbContext();
        await SeedUsersAsync(context);
        var service = new ChatService(context, _currentUserMock.Object, _notifierMock.Object);

        var group = await service.CreateGroupConversationAsync(new CreateGroupChatRequestDto
        {
            Title = "Polity Revision Squad",
            MemberIds = new List<Guid> { _bobId, _unapprovedId }
        });

        group.IsGroup.Should().BeTrue();
        group.Title.Should().Be("Polity Revision Squad");
        group.Members.Should().HaveCount(2);
        group.Members.Single(m => m.UserId == _aliceId).IsAdmin.Should().BeTrue();

        var updated = await service.AddGroupMembersAsync(group.Id, new AddGroupMembersRequestDto
        {
            UserIds = new List<Guid> { _charlieId }
        });

        updated.Members.Should().HaveCount(3);
        updated.Members.Select(m => m.UserId).Should().Contain(_charlieId);
    }

    [Fact]
    public async Task SendMessageAndGetMessages_PersistsTracksUnreadAndNotifies()
    {
        using var context = CreateDbContext();
        await SeedUsersAsync(context);
        var service = new ChatService(context, _currentUserMock.Object, _notifierMock.Object);

        var dm = await service.GetOrCreateDirectConversationAsync(_bobId);
        var sent = await service.SendMessageAsync(dm.Id, new SendMessageRequestDto { Content = "Hi Bob, ready for the mock test?" });

        sent.Content.Should().Be("Hi Bob, ready for the mock test?");
        sent.SenderName.Should().Be("Alice Sharma");

        _notifierMock.Verify(n => n.NotifyMessageAsync(
            It.Is<IReadOnlyCollection<Guid>>(ids => ids.Contains(_aliceId) && ids.Contains(_bobId)),
            It.Is<ChatMessageDto>(m => m.Id == sent.Id),
            It.IsAny<CancellationToken>()), Times.Once);

        // Bob checks conversation list -> sees 1 unread
        _currentUserMock.Setup(u => u.UserId).Returns(_bobId);
        var bobConvs = await service.GetMyConversationsAsync();
        bobConvs.Should().ContainSingle(c => c.Id == dm.Id && c.UnreadCount == 1);

        // Bob reads messages -> unread clears to 0
        var msgs = await service.GetMessagesAsync(dm.Id);
        msgs.Should().ContainSingle(m => m.Id == sent.Id);

        var bobConvsAfterRead = await service.GetMyConversationsAsync();
        bobConvsAfterRead.Single(c => c.Id == dm.Id).UnreadCount.Should().Be(0);
    }

    [Fact]
    public async Task GetMessagesAsync_NonMember_ThrowsForbidden()
    {
        using var context = CreateDbContext();
        await SeedUsersAsync(context);
        var service = new ChatService(context, _currentUserMock.Object, _notifierMock.Object);

        var dm = await service.GetOrCreateDirectConversationAsync(_bobId);

        _currentUserMock.Setup(u => u.UserId).Returns(_charlieId);
        var act = () => service.GetMessagesAsync(dm.Id);
        var ex = await act.Should().ThrowAsync<AuthException>();
        ex.Which.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task LeaveGroupAsync_RemovesMemberAndDeletesEmptyGroup()
    {
        using var context = CreateDbContext();
        await SeedUsersAsync(context);
        var service = new ChatService(context, _currentUserMock.Object, _notifierMock.Object);

        var group = await service.CreateGroupConversationAsync(new CreateGroupChatRequestDto
        {
            Title = "Temp Group",
            MemberIds = new List<Guid> { _bobId }
        });

        await service.LeaveGroupAsync(group.Id);
        (await context.ChatConversations.CountAsync()).Should().Be(1);

        _currentUserMock.Setup(u => u.UserId).Returns(_bobId);
        await service.LeaveGroupAsync(group.Id);
        (await context.ChatConversations.CountAsync()).Should().Be(0);
    }
}
