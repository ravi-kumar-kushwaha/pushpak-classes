using PushpakClasses.Domain.Enums;

namespace PushpakClasses.Application.Common.Models;

public class UserQueryParameters
{
    private const int MaxPageSize = 100;
    private int _pageSize = 10;
    private int _pageNumber = 1;

    public int PageNumber
    {
        get => _pageNumber;
        set => _pageNumber = value < 1 ? 1 : value;
    }

    public int Page
    {
        get => _pageNumber;
        set => PageNumber = value;
    }

    public int PageSize
    {
        get => _pageSize;
        set => _pageSize = value > MaxPageSize ? MaxPageSize : (value < 1 ? 10 : value);
    }

    public string? SearchQuery { get; set; }

    public string? Search
    {
        get => SearchQuery;
        set => SearchQuery = value;
    }

    public UserRole? Role { get; set; }
    public bool? IsActive { get; set; }
    public bool? IsApproved { get; set; }

    public string SortBy { get; set; } = "CreatedAtUtc";
    public string SortDirection { get; set; } = "desc"; // "asc" or "desc"

    public string SortDir
    {
        get => SortDirection;
        set => SortDirection = value;
    }
}
