using System.Net;
using FluentAssertions;
using Hangfire;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;
using Moq;
using PushpakClasses.Application.Common.Exceptions;
using PushpakClasses.Application.Common.Interfaces;
using PushpakClasses.Application.Common.Models;
using PushpakClasses.Application.Features.Auth.Dtos;
using PushpakClasses.Application.Features.Users.Dtos;
using PushpakClasses.Domain.Entities;
using PushpakClasses.Domain.Enums;
using PushpakClasses.Infrastructure.Persistence;
using PushpakClasses.Infrastructure.Services;
using Xunit;

namespace PushpakClasses.UnitTests.Features.Auth;

public class StudentApprovalTests
{
    private readonly PasswordHasherService _hasher = new();
    private readonly JwtTokenService _jwtService;
    private readonly Mock<IEmailService> _emailMock = new();
    private readonly IOptions<EmailSettings> _emailOptions = Options.Create(new EmailSettings());

    public StudentApprovalTests()
    {
        var jwtOptions = Options.Create(new JwtSettings
        {
            Secret = "Super_Secret_Testing_Key_At_Least_32_Chars_Long!",
            Issuer = "PushpakClasses.Api",
            Audience = "PushpakClasses.Client",
            AccessTokenExpirationMinutes = 15,
            RefreshTokenExpirationDays = 7
        });
        _jwtService = new JwtTokenService(jwtOptions);
    }

    private PushpakClassesDbContext CreateDbContext()
    {
        var options = new DbContextOptionsBuilder<PushpakClassesDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new PushpakClassesDbContext(options);
    }

    private AuthService CreateAuthService(PushpakClassesDbContext context) =>
        new(context, _hasher, _jwtService, _emailMock.Object, _emailOptions, NullLogger<AuthService>.Instance);

    [Fact]
    public async Task SignupAsync_SetsIsApprovedFalse_ForNewStudent()
    {
        using var context = CreateDbContext();
        var authService = CreateAuthService(context);

        var res = await authService.SignupAsync(new SignupRequestDto
        {
            FullName = "New Student",
            Email = "newstudent@pushpakclasses.com",
            Password = "Password@123!",
            ConfirmPassword = "Password@123!"
        });

        res.Message.Should().Contain("administrator approval");

        var user = await context.Users.FirstOrDefaultAsync(u => u.Email == "newstudent@pushpakclasses.com");
        user.Should().NotBeNull();
        user!.IsApproved.Should().BeFalse();
        user.IsActive.Should().BeTrue();
    }

    [Fact]
    public async Task LoginAsync_WhenStudentNotApproved_ThrowsForbidden()
    {
        using var context = CreateDbContext();
        var authService = CreateAuthService(context);

        await authService.SignupAsync(new SignupRequestDto
        {
            FullName = "Pending Student",
            Email = "pending@pushpakclasses.com",
            Password = "Password@123!",
            ConfirmPassword = "Password@123!"
        });

        var act = () => authService.LoginAsync(new LoginRequestDto
        {
            Email = "pending@pushpakclasses.com",
            Password = "Password@123!"
        });

        var ex = await act.Should().ThrowAsync<AuthException>();
        ex.Which.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        ex.Which.Message.Should().Contain("pending administrator approval");
    }

    [Fact]
    public async Task LoginAsync_WhenAdminApprovesStudent_SucceedsAndReturnsIsApprovedTrue()
    {
        using var context = CreateDbContext();
        var authService = CreateAuthService(context);

        await authService.SignupAsync(new SignupRequestDto
        {
            FullName = "Approved Student",
            Email = "approved@pushpakclasses.com",
            Password = "Password@123!",
            ConfirmPassword = "Password@123!"
        });

        var student = await context.Users.FirstAsync(u => u.Email == "approved@pushpakclasses.com");
        var adminUserMock = new Mock<ICurrentUserService>();
        adminUserMock.Setup(u => u.UserId).Returns(Guid.NewGuid());
        var adminService = new AdminUserService(context, adminUserMock.Object, _hasher);

        var updated = await adminService.UpdateApprovalAsync(student.Id, new UpdateUserApprovalRequestDto { IsApproved = true });
        updated.IsApproved.Should().BeTrue();

        var loginResult = await authService.LoginAsync(new LoginRequestDto
        {
            Email = "approved@pushpakclasses.com",
            Password = "Password@123!"
        });

        loginResult.AccessToken.Should().NotBeNullOrEmpty();
        loginResult.User.IsApproved.Should().BeTrue();
    }

    [Fact]
    public async Task UpdateApprovalAsync_WhenRevoked_RevokesActiveRefreshTokensAndBlocksRefresh()
    {
        using var context = CreateDbContext();
        var authService = CreateAuthService(context);

        var user = new User
        {
            Id = Guid.NewGuid(),
            FullName = "Revoked Student",
            Email = "revoked@pushpakclasses.com",
            Role = UserRole.User,
            IsActive = true,
            IsApproved = true
        };
        user.PasswordHash = _hasher.HashPassword(user, "Password@123!");
        await context.Users.AddAsync(user);
        await context.SaveChangesAsync();

        var loginRes = await authService.LoginAsync(new LoginRequestDto
        {
            Email = "revoked@pushpakclasses.com",
            Password = "Password@123!"
        });

        var adminMock = new Mock<ICurrentUserService>();
        adminMock.Setup(u => u.UserId).Returns(Guid.NewGuid());
        var adminService = new AdminUserService(context, adminMock.Object, _hasher);

        await adminService.UpdateApprovalAsync(user.Id, new UpdateUserApprovalRequestDto { IsApproved = false });

        var refreshAct = () => authService.RefreshTokenAsync(new RefreshTokenRequestDto
        {
            RefreshToken = loginRes.RefreshToken
        });

        await refreshAct.Should().ThrowAsync<AuthException>();
    }

    [Fact]
    public async Task StartQuizAttemptAsync_WhenStudentNotApproved_ThrowsForbidden()
    {
        using var context = CreateDbContext();
        var student = new User
        {
            Id = Guid.NewGuid(),
            FullName = "Unapproved Test Taker",
            Email = "unapproved@pushpakclasses.com",
            Role = UserRole.User,
            IsActive = true,
            IsApproved = false
        };
        var category = new Category { Id = Guid.NewGuid(), Name = "Science" };
        var quiz = new Quiz
        {
            Id = Guid.NewGuid(),
            Title = "Biology Test",
            CategoryId = category.Id,
            DurationMinutes = 30,
            StartAtUtc = DateTime.UtcNow.AddMinutes(-5),
            EndAtUtc = DateTime.UtcNow.AddHours(1),
            MaxAttempts = 1,
            IsPublished = true
        };
        await context.Users.AddAsync(student);
        await context.Categories.AddAsync(category);
        await context.Quizzes.AddAsync(quiz);
        await context.SaveChangesAsync();

        var currentUserMock = new Mock<ICurrentUserService>();
        currentUserMock.Setup(u => u.UserId).Returns(student.Id);
        currentUserMock.Setup(u => u.Role).Returns("User");

        var redisService = new RedisService(Options.Create(new RedisSettings { Enabled = false }), NullLogger<RedisService>.Instance);
        var attemptService = new QuizAttemptService(context, currentUserMock.Object, redisService, new Mock<IBackgroundJobClient>().Object);

        var act = () => attemptService.StartQuizAttemptAsync(quiz.Id);
        var ex = await act.Should().ThrowAsync<AuthException>();
        ex.Which.StatusCode.Should().Be(HttpStatusCode.Forbidden);
        ex.Which.Message.Should().Contain("administrator approval");
    }

    [Fact]
    public async Task GetUsersAsync_FiltersByIsApprovedStatus()
    {
        using var context = CreateDbContext();
        await context.Users.AddRangeAsync(
            new User { Id = Guid.NewGuid(), FullName = "Approved One", Email = "a1@test.com", Role = UserRole.User, IsApproved = true },
            new User { Id = Guid.NewGuid(), FullName = "Pending One", Email = "p1@test.com", Role = UserRole.User, IsApproved = false },
            new User { Id = Guid.NewGuid(), FullName = "Pending Two", Email = "p2@test.com", Role = UserRole.User, IsApproved = false }
        );
        await context.SaveChangesAsync();

        var adminService = new AdminUserService(context, new Mock<ICurrentUserService>().Object, _hasher);

        var pending = await adminService.GetUsersAsync(new UserQueryParameters { IsApproved = false });
        pending.TotalCount.Should().Be(2);
        pending.Items.Should().OnlyContain(u => !u.IsApproved);

        var approved = await adminService.GetUsersAsync(new UserQueryParameters { IsApproved = true });
        approved.TotalCount.Should().Be(1);
        approved.Items.Should().ContainSingle(u => u.Email == "a1@test.com");
    }
}
