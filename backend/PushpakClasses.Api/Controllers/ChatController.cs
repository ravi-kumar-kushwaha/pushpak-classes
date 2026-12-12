using FluentValidation;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using PushpakClasses.Application.Common.Interfaces;
using PushpakClasses.Application.Features.Chat.Dtos;

namespace PushpakClasses.Api.Controllers;

[ApiController]
[Route("api/chat")]
[Authorize]
public class ChatController : ControllerBase
{
    private readonly IChatService _chatService;

    public ChatController(IChatService chatService)
    {
        _chatService = chatService;
    }

    [HttpGet("peers")]
    [ProducesResponseType(typeof(List<ChatPeerDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetPeers([FromQuery] string? search, CancellationToken cancellationToken)
    {
        var peers = await _chatService.GetPeersAsync(search, cancellationToken);
        return Ok(peers);
    }

    [HttpGet("conversations")]
    [ProducesResponseType(typeof(List<ChatConversationDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetConversations(CancellationToken cancellationToken)
    {
        var conversations = await _chatService.GetMyConversationsAsync(cancellationToken);
        return Ok(conversations);
    }

    [HttpPost("direct")]
    [ProducesResponseType(typeof(ChatConversationDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetOrCreateDirect(
        [FromBody] CreateDirectChatRequestDto request,
        [FromServices] IValidator<CreateDirectChatRequestDto> validator,
        CancellationToken cancellationToken)
    {
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            throw new ValidationException(validationResult.Errors);
        }

        var result = await _chatService.GetOrCreateDirectConversationAsync(request.TargetUserId, cancellationToken);
        return Ok(result);
    }

    [HttpPost("groups")]
    [ProducesResponseType(typeof(ChatConversationDto), StatusCodes.Status201Created)]
    public async Task<IActionResult> CreateGroup(
        [FromBody] CreateGroupChatRequestDto request,
        [FromServices] IValidator<CreateGroupChatRequestDto> validator,
        CancellationToken cancellationToken)
    {
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            throw new ValidationException(validationResult.Errors);
        }

        var result = await _chatService.CreateGroupConversationAsync(request, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, result);
    }

    [HttpPost("conversations/{id:guid}/members")]
    [ProducesResponseType(typeof(ChatConversationDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> AddGroupMembers(
        Guid id,
        [FromBody] AddGroupMembersRequestDto request,
        [FromServices] IValidator<AddGroupMembersRequestDto> validator,
        CancellationToken cancellationToken)
    {
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            throw new ValidationException(validationResult.Errors);
        }

        var result = await _chatService.AddGroupMembersAsync(id, request, cancellationToken);
        return Ok(result);
    }

    [HttpDelete("conversations/{id:guid}/leave")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> LeaveGroup(Guid id, CancellationToken cancellationToken)
    {
        await _chatService.LeaveGroupAsync(id, cancellationToken);
        return NoContent();
    }

    [HttpGet("conversations/{id:guid}/messages")]
    [ProducesResponseType(typeof(List<ChatMessageDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> GetMessages(
        Guid id,
        [FromQuery] int take = 60,
        [FromQuery] DateTime? beforeUtc = null,
        CancellationToken cancellationToken = default)
    {
        var messages = await _chatService.GetMessagesAsync(id, take, beforeUtc, cancellationToken);
        return Ok(messages);
    }

    [HttpPost("conversations/{id:guid}/messages")]
    [ProducesResponseType(typeof(ChatMessageDto), StatusCodes.Status201Created)]
    public async Task<IActionResult> SendMessage(
        Guid id,
        [FromBody] SendMessageRequestDto request,
        [FromServices] IValidator<SendMessageRequestDto> validator,
        CancellationToken cancellationToken)
    {
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            throw new ValidationException(validationResult.Errors);
        }

        var message = await _chatService.SendMessageAsync(id, request, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, message);
    }

    [HttpPost("conversations/{id:guid}/read")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> MarkRead(Guid id, CancellationToken cancellationToken)
    {
        await _chatService.MarkConversationReadAsync(id, cancellationToken);
        return NoContent();
    }
}
