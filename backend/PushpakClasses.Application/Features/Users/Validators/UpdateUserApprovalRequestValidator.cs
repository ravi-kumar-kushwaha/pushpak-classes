using FluentValidation;
using PushpakClasses.Application.Features.Users.Dtos;

namespace PushpakClasses.Application.Features.Users.Validators;

public class UpdateUserApprovalRequestValidator : AbstractValidator<UpdateUserApprovalRequestDto>
{
    public UpdateUserApprovalRequestValidator()
    {
        // Boolean values are valid for true and false.
    }
}
