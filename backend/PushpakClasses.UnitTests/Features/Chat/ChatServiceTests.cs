using System.IO.Compression;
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

    [Fact]
    public async Task SendAttachmentsAsync_SharesImageAndFile_AndBlocksNonMemberDownload()
    {
        using var context = CreateDbContext();
        await SeedUsersAsync(context);
        var service = new ChatService(context, _currentUserMock.Object, _notifierMock.Object);

        var dm = await service.GetOrCreateDirectConversationAsync(_bobId);
        var imgBytes = new byte[] { 0x89, 0x50, 0x4E, 0x47, 1, 2, 3 };
        var pdfBytes = new byte[] { 0x25, 0x50, 0x44, 0x46, 4, 5, 6 };

        var msg = await service.SendAttachmentsAsync(
            dm.Id,
            "Here are notes and diagram",
            new[]
            {
                new ChatUploadItem { FileName = "diagram.png", ContentType = "image/png", Data = imgBytes },
                new ChatUploadItem { FileName = "notes.pdf", ContentType = "application/pdf", Data = pdfBytes }
            });

        msg.Attachments.Should().HaveCount(2);
        msg.Attachments[0].Kind.Should().Be("Image");
        msg.Attachments[1].Kind.Should().Be("File");

        var fetchedMsgs = await service.GetMessagesAsync(dm.Id);
        fetchedMsgs.Should().ContainSingle();
        fetchedMsgs[0].Attachments.Should().HaveCount(2);

        // Authorized peer downloads PDF
        _currentUserMock.Setup(u => u.UserId).Returns(_bobId);
        var downloaded = await service.DownloadAttachmentAsync(msg.Attachments[1].Id);
        downloaded.Should().NotBeNull();
        downloaded!.Value.FileName.Should().Be("notes.pdf");
        downloaded.Value.Data.Should().Equal(pdfBytes);

        // Non-member cannot download
        _currentUserMock.Setup(u => u.UserId).Returns(_charlieId);
        var act = () => service.DownloadAttachmentAsync(msg.Attachments[0].Id);
        var ex = await act.Should().ThrowAsync<AuthException>();
        ex.Which.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task SendAttachmentsAsync_AsFolderArchive_BundlesFilesIntoZipWithPaths()
    {
        using var context = CreateDbContext();
        await SeedUsersAsync(context);
        var service = new ChatService(context, _currentUserMock.Object, _notifierMock.Object);

        var group = await service.CreateGroupConversationAsync(new CreateGroupChatRequestDto
        {
            Title = "Notes Sharing",
            MemberIds = new List<Guid> { _bobId }
        });

        var msg = await service.SendAttachmentsAsync(
            group.Id,
            null,
            new[]
            {
                new ChatUploadItem { FileName = "ch1.txt", RelativePath = "Polity/Ch1/ch1.txt", ContentType = "text/plain", Data = System.Text.Encoding.UTF8.GetBytes("Article 14") },
                new ChatUploadItem { FileName = "ch2.txt", RelativePath = "Polity/Ch2/ch2.txt", ContentType = "text/plain", Data = System.Text.Encoding.UTF8.GetBytes("Article 21") }
            },
            asFolderArchive: true,
            folderName: "Polity");

        msg.Attachments.Should().ContainSingle();
        var zipAtt = msg.Attachments[0];
        zipAtt.Kind.Should().Be("FolderArchive");
        zipAtt.FileName.Should().Be("Polity.zip");
        zipAtt.ItemCount.Should().Be(2);

        var downloaded = await service.DownloadAttachmentAsync(zipAtt.Id);
        using var ms = new MemoryStream(downloaded!.Value.Data);
        using var archive = new ZipArchive(ms, ZipArchiveMode.Read);
        archive.Entries.Select(e => e.FullName).Should().BeEquivalentTo(new[] { "Polity/Ch1/ch1.txt", "Polity/Ch2/ch2.txt" });
    }

    [Fact]
    public async Task SendAttachmentsAsync_BlockedExecutable_ThrowsBadRequest()
    {
        using var context = CreateDbContext();
        await SeedUsersAsync(context);
        var service = new ChatService(context, _currentUserMock.Object, _notifierMock.Object);

        var dm = await service.GetOrCreateDirectConversationAsync(_bobId);
        var act = () => service.SendAttachmentsAsync(
            dm.Id,
            null,
            new[] { new ChatUploadItem { FileName = "malware.exe", ContentType = "application/octet-stream", Data = new byte[] { 1, 2 } } });

        var ex = await act.Should().ThrowAsync<AuthException>();
        ex.Which.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Fact]
    public async Task UploadGroupAvatarAsync_PersistsPhotoSetsUrlAndServesViaGetGroupAvatar()
    {
        using var context = CreateDbContext();
        await SeedUsersAsync(context);
        var service = new ChatService(context, _currentUserMock.Object, _notifierMock.Object);

        var group = await service.CreateGroupConversationAsync(new CreateGroupChatRequestDto
        {
            Title = "Polity Group",
            MemberIds = new List<Guid> { _bobId }
        });
        var imageBytes = new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A };

        await using var stream = new System.IO.MemoryStream(imageBytes);
        var updated = await service.UploadGroupAvatarAsync(group.Id, stream, "group.png", "image/png");

        updated.AvatarUrl.Should().StartWith($"/api/chat/conversations/{group.Id}/avatar?v=");
        var stored = await service.GetGroupAvatarAsync(group.Id);
        stored.Should().NotBeNull();
        stored!.Value.ContentType.Should().Be("image/png");
        stored.Value.Data.Should().Equal(imageBytes);

        // Replace with a JPEG image
        var jpegBytes = new byte[] { 0xFF, 0xD8, 0xFF, 0xE0 };
        await using var replaceStream = new System.IO.MemoryStream(jpegBytes);
        var replaced = await service.UploadGroupAvatarAsync(group.Id, replaceStream, "updated.jpg", "image/jpeg");

        replaced.AvatarUrl.Should().StartWith($"/api/chat/conversations/{group.Id}/avatar?v=");
        var storedAfterReplace = await service.GetGroupAvatarAsync(group.Id);
        storedAfterReplace!.Value.ContentType.Should().Be("image/jpeg");
        storedAfterReplace.Value.Data.Should().Equal(jpegBytes);
    }

    [Fact]
    public async Task UploadGroupAvatarAsync_NonMemberOrDirectChat_ThrowsForbiddenOrBadRequest()
    {
        using var context = CreateDbContext();
        await SeedUsersAsync(context);
        var service = new ChatService(context, _currentUserMock.Object, _notifierMock.Object);

        var dm = await service.GetOrCreateDirectConversationAsync(_bobId);
        await using var dmStream = new System.IO.MemoryStream(new byte[] { 1, 2, 3 });
        var dmAct = () => service.UploadGroupAvatarAsync(dm.Id, dmStream, "avatar.png", "image/png");
        var dmEx = await dmAct.Should().ThrowAsync<AuthException>();
        dmEx.Which.StatusCode.Should().Be(HttpStatusCode.BadRequest);

        var group = await service.CreateGroupConversationAsync(new CreateGroupChatRequestDto
        {
            Title = "Alice & Bob",
            MemberIds = new List<Guid> { _bobId }
        });
        _currentUserMock.Setup(u => u.UserId).Returns(_charlieId);

        await using var nonMemberStream = new System.IO.MemoryStream(new byte[] { 1, 2, 3 });
        var nonMemberAct = () => service.UploadGroupAvatarAsync(group.Id, nonMemberStream, "avatar.png", "image/png");
        var nonMemberEx = await nonMemberAct.Should().ThrowAsync<AuthException>();
        nonMemberEx.Which.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task RemoveGroupAvatarAsync_DeletesPhotoAndClearsAvatarUrl()
    {
        using var context = CreateDbContext();
        await SeedUsersAsync(context);
        var service = new ChatService(context, _currentUserMock.Object, _notifierMock.Object);

        var group = await service.CreateGroupConversationAsync(new CreateGroupChatRequestDto
        {
            Title = "CSAT Prep",
            MemberIds = new List<Guid> { _bobId }
        });
        await using var stream = new System.IO.MemoryStream(new byte[] { 0x89, 0x50, 0x4E, 0x47 });
        await service.UploadGroupAvatarAsync(group.Id, stream, "group.png", "image/png");

        var cleared = await service.RemoveGroupAvatarAsync(group.Id);

        cleared.AvatarUrl.Should().BeNull();
        (await service.GetGroupAvatarAsync(group.Id)).Should().BeNull();
    }

    [Fact]
    public async Task WhatsAppFeatures_ReplyEditReactStarForwardAndDelete_WorkEndToEnd()
    {
        using var context = CreateDbContext();
        await SeedUsersAsync(context);
        var service = new ChatService(context, _currentUserMock.Object, _notifierMock.Object);

        var dm = await service.GetOrCreateDirectConversationAsync(_bobId);
        var group = await service.CreateGroupConversationAsync(new CreateGroupChatRequestDto
        {
            Title = "CSAT Study Room",
            MemberIds = new List<Guid> { _bobId }
        });

        // Send and reply
        var original = await service.SendMessageAsync(dm.Id, new SendMessageRequestDto { Content = "Check Article 21 notes" });
        _currentUserMock.Setup(u => u.UserId).Returns(_bobId);
        var reply = await service.SendMessageAsync(dm.Id, new SendMessageRequestDto
        {
            Content = "Got it, thanks!",
            ReplyToMessageId = original.Id
        });
        reply.ReplyTo.Should().NotBeNull();
        reply.ReplyTo!.MessageId.Should().Be(original.Id);
        reply.ReplyTo.ContentSnippet.Should().Contain("Article 21");

        // Bob cannot edit Alice's message
        var editUnauthorized = () => service.EditMessageAsync(original.Id, new EditMessageRequestDto { Content = "Hacked" });
        (await editUnauthorized.Should().ThrowAsync<AuthException>()).Which.StatusCode.Should().Be(HttpStatusCode.Forbidden);

        // React, toggle same reaction off, replace reaction
        var reacted1 = await service.ReactToMessageAsync(original.Id, new ReactMessageRequestDto { Emoji = "👍" });
        reacted1.Reactions.Should().ContainSingle(r => r.UserId == _bobId && r.Emoji == "👍");
        var reactedReplaced = await service.ReactToMessageAsync(original.Id, new ReactMessageRequestDto { Emoji = "❤️" });
        reactedReplaced.Reactions.Should().ContainSingle(r => r.Emoji == "❤️");
        var reactedRemoved = await service.ReactToMessageAsync(original.Id, new ReactMessageRequestDto { Emoji = "❤️" });
        reactedRemoved.Reactions.Should().BeEmpty();

        // Star and verify per-user flag
        var starred = await service.ToggleStarMessageAsync(original.Id);
        starred.IsStarred.Should().BeTrue();
        var bobFeed = await service.GetMessagesAsync(dm.Id);
        bobFeed.Single(m => m.Id == original.Id).IsStarred.Should().BeTrue();

        // Alice edits & forwards to group, then deletes
        _currentUserMock.Setup(u => u.UserId).Returns(_aliceId);
        var edited = await service.EditMessageAsync(original.Id, new EditMessageRequestDto { Content = "Check Article 21 updated notes" });
        edited.IsEdited.Should().BeTrue();
        edited.Content.Should().Be("Check Article 21 updated notes");

        var forwarded = await service.ForwardMessageAsync(original.Id, new ForwardMessageRequestDto
        {
            TargetConversationIds = new List<Guid> { group.Id }
        });
        forwarded.Should().ContainSingle();
        forwarded[0].IsForwarded.Should().BeTrue();
        forwarded[0].Content.Should().Be("Check Article 21 updated notes");

        var deleted = await service.DeleteMessageAsync(original.Id);
        deleted.IsDeleted.Should().BeTrue();
        deleted.Content.Should().BeEmpty();
    }

    [Fact]
    public async Task SendAttachmentsAsync_VoiceNoteAudio_AndUpdateGroupTitle_WorkCleanly()
    {
        using var context = CreateDbContext();
        await SeedUsersAsync(context);
        var service = new ChatService(context, _currentUserMock.Object, _notifierMock.Object);

        var group = await service.CreateGroupConversationAsync(new CreateGroupChatRequestDto
        {
            Title = "Initial Group",
            MemberIds = new List<Guid> { _bobId }
        });

        var renamed = await service.UpdateGroupTitleAsync(group.Id, new UpdateGroupTitleRequestDto { Title = "Polity Finals Prep" });
        renamed.Title.Should().Be("Polity Finals Prep");

        var voiceMsg = await service.SendAttachmentsAsync(
            group.Id,
            null,
            new[] { new ChatUploadItem { FileName = "voice-note.webm", ContentType = "audio/webm", Data = new byte[] { 1, 2, 3, 4 } } });

        voiceMsg.Attachments.Should().ContainSingle(a => a.Kind == "Audio" && a.FileName == "voice-note.webm");
    }
}
