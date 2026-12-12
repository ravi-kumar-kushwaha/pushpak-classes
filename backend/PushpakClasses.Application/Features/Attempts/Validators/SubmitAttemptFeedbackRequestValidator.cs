using FluentValidation;
using PushpakClasses.Application.Features.Attempts.Dtos;

namespace PushpakClasses.Application.Features.Attempts.Validators;

public class SubmitAttemptFeedbackRequestValidator : AbstractValidator<SubmitAttemptFeedbackRequestDto>
{
    private static readonly string[] AllowedDifficulties = { "Easy", "Balanced", "Challenging", "TooHard" };

    public SubmitAttemptFeedbackRequestValidator()
    {
        RuleFor(x => x.Rating)
            .InclusiveBetween(1, 5)
            .WithMessage("Rating must be between 1 and 5 stars.");

        RuleFor(x => x.Difficulty)
            .Must(d => string.IsNullOrWhiteSpace(d) || AllowedDifficulties.Contains(d.Trim(), StringComparer.OrdinalIgnoreCase))
            .WithMessage("Difficulty must be Easy, Balanced, Challenging, or TooHard.")
            .MaximumLength(50);

        RuleFor(x => x.Comment)
            .MaximumLength(1500)
            .WithMessage("Feedback comment must not exceed 1500 characters.");
    }
}
