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
using PushpakClasses.Application.Features.Attempts.Dtos;
using PushpakClasses.Application.Features.Attempts.Validators;
using PushpakClasses.Domain.Entities;
using PushpakClasses.Domain.Enums;
using PushpakClasses.Infrastructure.Persistence;
using PushpakClasses.Infrastructure.Services;
using Xunit;

namespace PushpakClasses.UnitTests.Features.Attempts;

public class AttemptFeedbackTests
{
    private readonly Mock<ICurrentUserService> _currentUserMock = new();
    private readonly Mock<IBackgroundJobClient> _backgroundJobClientMock = new();
    private readonly IRedisService _redisService;
    private readonly Guid _userId = Guid.NewGuid();
    private readonly Guid _otherUserId = Guid.NewGuid();

    public AttemptFeedbackTests()
    {
        _currentUserMock.Setup(u => u.UserId).Returns(_userId);
        _currentUserMock.Setup(u => u.Role).Returns("User");

        var redisOptions = Options.Create(new RedisSettings { Enabled = false });
        _redisService = new RedisService(redisOptions, NullLogger<RedisService>.Instance);
    }

    private PushpakClassesDbContext CreateDbContext()
    {
        var options = new DbContextOptionsBuilder<PushpakClassesDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .Options;
        return new PushpakClassesDbContext(options);
    }

    private QuizAttemptService CreateAttemptService(PushpakClassesDbContext context) =>
        new(context, _currentUserMock.Object, _redisService, _backgroundJobClientMock.Object);

    private ReportService CreateReportService(PushpakClassesDbContext context) =>
        new(context, _currentUserMock.Object);

    private async Task<(User Owner, Quiz Quiz, QuizAttempt Attempt)> SeedSubmittedAttemptAsync(
        PushpakClassesDbContext context,
        QuizAttemptStatus status = QuizAttemptStatus.Submitted)
    {
        var user = new User
        {
            Id = _userId,
            FullName = "Aarav Sharma",
            Email = "aarav@example.com",
            PasswordHash = "hash",
            Role = UserRole.User,
            IsActive = true
        };
        var otherUser = new User
        {
            Id = _otherUserId,
            FullName = "Neha Verma",
            Email = "neha@example.com",
            PasswordHash = "hash",
            Role = UserRole.User,
            IsActive = true
        };
        await context.Users.AddRangeAsync(user, otherUser);

        var category = new Category { Id = Guid.NewGuid(), Name = "Physics" };
        await context.Categories.AddAsync(category);

        var quiz = new Quiz
        {
            Id = Guid.NewGuid(),
            Title = "Electrostatics Mock Test",
            Description = "Gauss Law & Potential",
            CategoryId = category.Id,
            DurationMinutes = 30,
            StartAtUtc = DateTime.UtcNow.AddDays(-1),
            EndAtUtc = DateTime.UtcNow.AddDays(1),
            PassingPercent = 50,
            MaxAttempts = 2,
            IsPublished = true,
            IsDeleted = false
        };
        await context.Quizzes.AddAsync(quiz);

        var attempt = new QuizAttempt
        {
            Id = Guid.NewGuid(),
            QuizId = quiz.Id,
            UserId = _userId,
            Status = status,
            StartedAtUtc = DateTime.UtcNow.AddMinutes(-20),
            EndsAtUtc = DateTime.UtcNow.AddMinutes(10),
            SubmittedAtUtc = status == QuizAttemptStatus.InProgress ? null : DateTime.UtcNow.AddMinutes(-5),
            Score = 8,
            TotalMarks = 10,
            Percent = 80m,
            Passed = true
        };
        await context.QuizAttempts.AddAsync(attempt);
        await context.SaveChangesAsync();

        return (user, quiz, attempt);
    }

    [Fact]
    public async Task SubmitAttemptFeedbackAsync_PersistsFeedbackAndAuditLog()
    {
        using var context = CreateDbContext();
        var (_, quiz, attempt) = await SeedSubmittedAttemptAsync(context);
        var service = CreateAttemptService(context);

        var result = await service.SubmitAttemptFeedbackAsync(attempt.Id, new SubmitAttemptFeedbackRequestDto
        {
            Rating = 5,
            Difficulty = "Balanced",
            Comment = "  Clear questions and accurate timer!  "
        });

        result.AttemptId.Should().Be(attempt.Id);
        result.QuizId.Should().Be(quiz.Id);
        result.QuizTitle.Should().Be("Electrostatics Mock Test");
        result.UserFullName.Should().Be("Aarav Sharma");
        result.Rating.Should().Be(5);
        result.Difficulty.Should().Be("Balanced");
        result.Comment.Should().Be("Clear questions and accurate timer!");

        var saved = await context.AttemptFeedbacks.FirstOrDefaultAsync(f => f.AttemptId == attempt.Id);
        saved.Should().NotBeNull();
        saved!.Rating.Should().Be(5);

        var audit = await context.AuditLogs.FirstOrDefaultAsync(a => a.Action == "UserSubmitAttemptFeedback");
        audit.Should().NotBeNull();
    }

    [Fact]
    public async Task SubmitAttemptFeedbackAsync_DuplicateSubmission_ThrowsConflict()
    {
        using var context = CreateDbContext();
        var (_, _, attempt) = await SeedSubmittedAttemptAsync(context);
        var service = CreateAttemptService(context);

        await service.SubmitAttemptFeedbackAsync(attempt.Id, new SubmitAttemptFeedbackRequestDto
        {
            Rating = 4,
            Difficulty = "Easy"
        });

        var act = async () => await service.SubmitAttemptFeedbackAsync(attempt.Id, new SubmitAttemptFeedbackRequestDto
        {
            Rating = 5
        });

        var ex = await Assert.ThrowsAsync<AuthException>(act);
        ex.StatusCode.Should().Be(HttpStatusCode.Conflict);
    }

    [Fact]
    public async Task SubmitAttemptFeedbackAsync_NonOwner_ThrowsForbidden()
    {
        using var context = CreateDbContext();
        var (_, _, attempt) = await SeedSubmittedAttemptAsync(context);
        _currentUserMock.Setup(u => u.UserId).Returns(_otherUserId);
        var service = CreateAttemptService(context);

        var act = async () => await service.SubmitAttemptFeedbackAsync(attempt.Id, new SubmitAttemptFeedbackRequestDto
        {
            Rating = 4
        });

        var ex = await Assert.ThrowsAsync<AuthException>(act);
        ex.StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }

    [Fact]
    public async Task SubmitAttemptFeedbackAsync_InProgressAttempt_ThrowsBadRequest()
    {
        using var context = CreateDbContext();
        var (_, _, attempt) = await SeedSubmittedAttemptAsync(context, QuizAttemptStatus.InProgress);
        var service = CreateAttemptService(context);

        var act = async () => await service.SubmitAttemptFeedbackAsync(attempt.Id, new SubmitAttemptFeedbackRequestDto
        {
            Rating = 3
        });

        var ex = await Assert.ThrowsAsync<AuthException>(act);
        ex.StatusCode.Should().Be(HttpStatusCode.BadRequest);
    }

    [Theory]
    [InlineData(0, "Balanced", null, false)]
    [InlineData(6, "Balanced", null, false)]
    [InlineData(5, "Impossible", null, false)]
    [InlineData(5, "Balanced", null, true)]
    [InlineData(1, "TooHard", "Needs clearer diagrams", true)]
    public void Validator_EnforcesRatingDifficultyAndCommentLimits(int rating, string? difficulty, string? comment, bool expectedValid)
    {
        var validator = new SubmitAttemptFeedbackRequestValidator();
        var result = validator.Validate(new SubmitAttemptFeedbackRequestDto
        {
            Rating = rating,
            Difficulty = difficulty,
            Comment = comment
        });

        result.IsValid.Should().Be(expectedValid);
    }

    [Fact]
    public void Validator_RejectsCommentOver1500Chars()
    {
        var validator = new SubmitAttemptFeedbackRequestValidator();
        var result = validator.Validate(new SubmitAttemptFeedbackRequestDto
        {
            Rating = 4,
            Comment = new string('a', 1501)
        });

        result.IsValid.Should().BeFalse();
    }

    [Fact]
    public async Task GetAttemptReviewAsync_IncludesSubmittedFeedback()
    {
        using var context = CreateDbContext();
        var (_, quiz, attempt) = await SeedSubmittedAttemptAsync(context);
        await context.AttemptFeedbacks.AddAsync(new AttemptFeedback
        {
            Id = Guid.NewGuid(),
            AttemptId = attempt.Id,
            QuizId = quiz.Id,
            UserId = _userId,
            Rating = 5,
            Difficulty = "Challenging",
            Comment = "Great conceptual problems!",
            CreatedAtUtc = DateTime.UtcNow
        });
        await context.SaveChangesAsync();

        var reportService = CreateReportService(context);
        var review = await reportService.GetAttemptReviewAsync(attempt.Id);

        review.Feedback.Should().NotBeNull();
        review.Feedback!.Rating.Should().Be(5);
        review.Feedback.Difficulty.Should().Be("Challenging");
        review.Feedback.Comment.Should().Be("Great conceptual problems!");
    }

    [Fact]
    public async Task GetAdminFeedbackAsync_ReturnsSummaryMetricsAndFilters()
    {
        using var context = CreateDbContext();
        var (_, quiz, attempt1) = await SeedSubmittedAttemptAsync(context);

        var quiz2 = new Quiz
        {
            Id = Guid.NewGuid(),
            Title = "Organic Chemistry",
            Description = "Hydrocarbons",
            CategoryId = quiz.CategoryId,
            DurationMinutes = 25,
            StartAtUtc = DateTime.UtcNow.AddDays(-1),
            EndAtUtc = DateTime.UtcNow.AddDays(1),
            PassingPercent = 50,
            MaxAttempts = 1,
            IsPublished = true,
            IsDeleted = false
        };
        await context.Quizzes.AddAsync(quiz2);

        var attempt2 = new QuizAttempt
        {
            Id = Guid.NewGuid(),
            QuizId = quiz2.Id,
            UserId = _otherUserId,
            Status = QuizAttemptStatus.Submitted,
            StartedAtUtc = DateTime.UtcNow.AddMinutes(-30),
            EndsAtUtc = DateTime.UtcNow.AddMinutes(-5),
            SubmittedAtUtc = DateTime.UtcNow.AddMinutes(-10),
            Score = 6,
            TotalMarks = 10,
            Percent = 60m,
            Passed = true
        };
        await context.QuizAttempts.AddAsync(attempt2);

        await context.AttemptFeedbacks.AddRangeAsync(
            new AttemptFeedback
            {
                Id = Guid.NewGuid(),
                AttemptId = attempt1.Id,
                QuizId = quiz.Id,
                UserId = _userId,
                Rating = 5,
                Difficulty = "Balanced",
                Comment = "Excellent experience",
                CreatedAtUtc = DateTime.UtcNow.AddMinutes(-2)
            },
            new AttemptFeedback
            {
                Id = Guid.NewGuid(),
                AttemptId = attempt2.Id,
                QuizId = quiz2.Id,
                UserId = _otherUserId,
                Rating = 3,
                Difficulty = "TooHard",
                Comment = "Time was short",
                CreatedAtUtc = DateTime.UtcNow.AddMinutes(-1)
            });
        await context.SaveChangesAsync();

        var reportService = CreateReportService(context);

        var allSummary = await reportService.GetAdminFeedbackAsync(new AdminFeedbackQueryParameters
        {
            PageNumber = 1,
            PageSize = 10
        });

        allSummary.TotalResponses.Should().Be(2);
        allSummary.AverageRating.Should().Be(4.0);
        allSummary.FiveStarCount.Should().Be(1);
        allSummary.Feedbacks.Items.Should().HaveCount(2);

        var filtered = await reportService.GetAdminFeedbackAsync(new AdminFeedbackQueryParameters
        {
            Rating = 5,
            SearchQuery = "Electrostatics"
        });

        filtered.TotalResponses.Should().Be(1);
        filtered.Feedbacks.Items.Should().ContainSingle(f => f.AttemptId == attempt1.Id);
    }
}
