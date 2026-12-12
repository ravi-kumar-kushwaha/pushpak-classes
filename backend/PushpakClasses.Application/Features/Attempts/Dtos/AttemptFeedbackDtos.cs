using PushpakClasses.Application.Common.Models;

namespace PushpakClasses.Application.Features.Attempts.Dtos;

public class SubmitAttemptFeedbackRequestDto
{
    public int Rating { get; set; }
    public string? Difficulty { get; set; }
    public string? Comment { get; set; }
}

public class AttemptFeedbackDto
{
    public Guid Id { get; set; }
    public Guid AttemptId { get; set; }
    public Guid QuizId { get; set; }
    public string QuizTitle { get; set; } = string.Empty;
    public Guid UserId { get; set; }
    public string UserFullName { get; set; } = string.Empty;
    public string UserEmail { get; set; } = string.Empty;
    public int Rating { get; set; }
    public string? Difficulty { get; set; }
    public string? Comment { get; set; }
    public DateTime CreatedAtUtc { get; set; }
}

public class AdminFeedbackQueryParameters : UserQueryParameters
{
    public Guid? QuizId { get; set; }
    public int? Rating { get; set; }
}

public class AdminFeedbackSummaryDto
{
    public PagedResult<AttemptFeedbackDto> Feedbacks { get; set; } = null!;
    public double AverageRating { get; set; }
    public int TotalResponses { get; set; }
    public int FiveStarCount { get; set; }
}
