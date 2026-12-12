using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PushpakClasses.Domain.Entities;

namespace PushpakClasses.Infrastructure.Persistence.Configurations;

public class ChatConversationConfiguration : IEntityTypeConfiguration<ChatConversation>
{
    public void Configure(EntityTypeBuilder<ChatConversation> builder)
    {
        builder.ToTable("ChatConversations");

        builder.HasKey(c => c.Id);

        builder.Property(c => c.Title)
            .HasMaxLength(120);

        builder.Property(c => c.AvatarUrl)
            .HasMaxLength(500);

        builder.Property(c => c.IsGroup)
            .IsRequired();

        builder.Property(c => c.DirectPairKey)
            .HasMaxLength(100);

        builder.Property(c => c.CreatedAtUtc)
            .IsRequired();

        builder.Property(c => c.LastMessageAtUtc)
            .IsRequired();

        builder.HasIndex(c => c.DirectPairKey)
            .IsUnique()
            .HasFilter("[DirectPairKey] IS NOT NULL");

        builder.HasIndex(c => c.LastMessageAtUtc);
    }
}
