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

    [HttpPut("conversations/{id:guid}/title")]
    [ProducesResponseType(typeof(ChatConversationDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> UpdateGroupTitle(
        Guid id,
        [FromBody] UpdateGroupTitleRequestDto request,
        [FromServices] IValidator<UpdateGroupTitleRequestDto> validator,
        CancellationToken cancellationToken)
    {
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            throw new ValidationException(validationResult.Errors);
        }

        var result = await _chatService.UpdateGroupTitleAsync(id, request, cancellationToken);
        return Ok(result);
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

    [HttpPost("conversations/{id:guid}/avatar")]
    [Consumes("multipart/form-data")]
    [ProducesResponseType(typeof(ChatConversationDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> UploadGroupAvatar(
        Guid id,
        IFormFile? photo,
        CancellationToken cancellationToken)
    {
        if (photo == null || photo.Length == 0)
        {
            return BadRequest(new { message = "Photo file is required." });
        }

        using var stream = photo.OpenReadStream();
        var result = await _chatService.UploadGroupAvatarAsync(id, stream, photo.FileName, photo.ContentType, cancellationToken);
        return Ok(result);
    }

    [HttpGet("conversations/{id:guid}/avatar")]
    [AllowAnonymous]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> GetGroupAvatar(Guid id, CancellationToken cancellationToken)
    {
        var photo = await _chatService.GetGroupAvatarAsync(id, cancellationToken);
        if (photo == null)
        {
            return NotFound();
        }

        Response.Headers.CacheControl = Request.Query.ContainsKey("v")
            ? "public, max-age=31536000, immutable"
            : "no-cache";

        return File(photo.Value.Data, photo.Value.ContentType);
    }

    [HttpDelete("conversations/{id:guid}/avatar")]
    [ProducesResponseType(typeof(ChatConversationDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> RemoveGroupAvatar(Guid id, CancellationToken cancellationToken)
    {
        var result = await _chatService.RemoveGroupAvatarAsync(id, cancellationToken);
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

    [HttpPost("conversations/{id:guid}/attachments")]
    [Consumes("multipart/form-data")]
    [RequestSizeLimit(16 * 1024 * 1024)]
    [RequestFormLimits(MultipartBodyLengthLimit = 16 * 1024 * 1024)]
    [ProducesResponseType(typeof(ChatMessageDto), StatusCodes.Status201Created)]
    public async Task<IActionResult> SendAttachments(
        Guid id,
        [FromForm] List<IFormFile> files,
        [FromForm] List<string>? relativePaths,
        [FromForm] string? caption,
        [FromForm] bool asFolderArchive = false,
        [FromForm] string? folderName = null,
        [FromForm] Guid? replyToMessageId = null,
        CancellationToken cancellationToken = default)
    {
        if (files == null || files.Count == 0)
        {
            return BadRequest(new { message = "Please upload at least one file, image, or folder." });
        }

        var items = new List<ChatUploadItem>(files.Count);
        for (int i = 0; i < files.Count; i++)
        {
            var formFile = files[i];
            if (formFile.Length == 0) continue;

            using var ms = new MemoryStream();
            await formFile.CopyToAsync(ms, cancellationToken);
            var relPath = (relativePaths != null && i < relativePaths.Count)
                ? relativePaths[i]
                : formFile.FileName;

            items.Add(new ChatUploadItem
            {
                FileName = formFile.FileName,
                RelativePath = relPath,
                ContentType = formFile.ContentType ?? "application/octet-stream",
                Data = ms.ToArray()
            });
        }

        var message = await _chatService.SendAttachmentsAsync(id, caption, items, asFolderArchive, folderName, replyToMessageId, cancellationToken);
        return StatusCode(StatusCodes.Status201Created, message);
    }

    [HttpPut("messages/{messageId:guid}")]
    [ProducesResponseType(typeof(ChatMessageDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> EditMessage(
        Guid messageId,
        [FromBody] EditMessageRequestDto request,
        [FromServices] IValidator<EditMessageRequestDto> validator,
        CancellationToken cancellationToken)
    {
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            throw new ValidationException(validationResult.Errors);
        }

        var message = await _chatService.EditMessageAsync(messageId, request, cancellationToken);
        return Ok(message);
    }

    [HttpDelete("messages/{messageId:guid}")]
    [ProducesResponseType(typeof(ChatMessageDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> DeleteMessage(Guid messageId, CancellationToken cancellationToken)
    {
        var message = await _chatService.DeleteMessageAsync(messageId, cancellationToken);
        return Ok(message);
    }

    [HttpPost("messages/{messageId:guid}/react")]
    [ProducesResponseType(typeof(ChatMessageDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> ReactToMessage(
        Guid messageId,
        [FromBody] ReactMessageRequestDto request,
        [FromServices] IValidator<ReactMessageRequestDto> validator,
        CancellationToken cancellationToken)
    {
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            throw new ValidationException(validationResult.Errors);
        }

        var message = await _chatService.ReactToMessageAsync(messageId, request, cancellationToken);
        return Ok(message);
    }

    [HttpPost("messages/{messageId:guid}/star")]
    [ProducesResponseType(typeof(ToggleStarResponseDto), StatusCodes.Status200OK)]
    public async Task<IActionResult> ToggleStarMessage(Guid messageId, CancellationToken cancellationToken)
    {
        var result = await _chatService.ToggleStarMessageAsync(messageId, cancellationToken);
        return Ok(result);
    }

    [HttpPost("messages/{messageId:guid}/forward")]
    [ProducesResponseType(typeof(List<ChatMessageDto>), StatusCodes.Status200OK)]
    public async Task<IActionResult> ForwardMessage(
        Guid messageId,
        [FromBody] ForwardMessageRequestDto request,
        [FromServices] IValidator<ForwardMessageRequestDto> validator,
        CancellationToken cancellationToken)
    {
        var validationResult = await validator.ValidateAsync(request, cancellationToken);
        if (!validationResult.IsValid)
        {
            throw new ValidationException(validationResult.Errors);
        }

        var messages = await _chatService.ForwardMessageAsync(messageId, request, cancellationToken);
        return Ok(messages);
    }

    [HttpGet("attachments/{attachmentId:guid}")]
    [ProducesResponseType(StatusCodes.Status200OK)]
    [ProducesResponseType(StatusCodes.Status404NotFound)]
    public async Task<IActionResult> DownloadAttachment(Guid attachmentId, CancellationToken cancellationToken)
    {
        var file = await _chatService.DownloadAttachmentAsync(attachmentId, cancellationToken);
        if (file == null)
        {
            return NotFound();
        }

        return File(file.Value.Data, file.Value.ContentType, file.Value.FileName);
    }

    [HttpPost("conversations/{id:guid}/read")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    public async Task<IActionResult> MarkRead(Guid id, CancellationToken cancellationToken)
    {
        await _chatService.MarkConversationReadAsync(id, cancellationToken);
        return NoContent();
    }
}
