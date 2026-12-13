using FluentValidation;
using PushpakClasses.Application.Features.Chat.Dtos;

namespace PushpakClasses.Application.Features.Chat.Validators;

public class CreateDirectChatRequestValidator : AbstractValidator<CreateDirectChatRequestDto>
{
    public CreateDirectChatRequestValidator()
    {
        RuleFor(x => x.TargetUserId)
            .NotEmpty().WithMessage("Target user is required.");
    }
}

public class CreateGroupChatRequestValidator : AbstractValidator<CreateGroupChatRequestDto>
{
    public CreateGroupChatRequestValidator()
    {
        RuleFor(x => x.Title)
            .NotEmpty().WithMessage("Group name is required.")
            .MaximumLength(120).WithMessage("Group name cannot exceed 120 characters.");

        RuleFor(x => x.MemberIds)
            .NotNull().WithMessage("Please select at least one student to add to the group.")
            .Must(m => m != null && m.Count > 0).WithMessage("Please select at least one student to add to the group.");
    }
}

public class AddGroupMembersRequestValidator : AbstractValidator<AddGroupMembersRequestDto>
{
    public AddGroupMembersRequestValidator()
    {
        RuleFor(x => x.UserIds)
            .NotNull()
            .Must(u => u != null && u.Count > 0).WithMessage("Please select at least one student to add.");
    }
}

public class SendMessageRequestValidator : AbstractValidator<SendMessageRequestDto>
{
    public SendMessageRequestValidator()
    {
        RuleFor(x => x.Content)
            .NotEmpty().WithMessage("Message cannot be empty.")
            .MaximumLength(2000).WithMessage("Message cannot exceed 2000 characters.");
    }
}

public class EditMessageRequestValidator : AbstractValidator<EditMessageRequestDto>
{
    public EditMessageRequestValidator()
    {
        RuleFor(x => x.Content)
            .NotEmpty().WithMessage("Message cannot be empty.")
            .MaximumLength(2000).WithMessage("Message cannot exceed 2000 characters.");
    }
}

public class ReactMessageRequestValidator : AbstractValidator<ReactMessageRequestDto>
{
    public ReactMessageRequestValidator()
    {
        RuleFor(x => x.Emoji)
            .NotEmpty().WithMessage("Reaction emoji is required.")
            .MaximumLength(16).WithMessage("Emoji length is invalid.");
    }
}

public class ForwardMessageRequestValidator : AbstractValidator<ForwardMessageRequestDto>
{
    public ForwardMessageRequestValidator()
    {
        RuleFor(x => x.TargetConversationIds)
            .NotNull()
            .Must(ids => ids != null && ids.Count > 0 && ids.Count <= 20)
            .WithMessage("Select between 1 and 20 conversations to forward to.");
    }
}

public class UpdateGroupTitleRequestValidator : AbstractValidator<UpdateGroupTitleRequestDto>
{
    public UpdateGroupTitleRequestValidator()
    {
        RuleFor(x => x.Title)
            .NotEmpty().WithMessage("Group name is required.")
            .MaximumLength(120).WithMessage("Group name cannot exceed 120 characters.");
    }
}
