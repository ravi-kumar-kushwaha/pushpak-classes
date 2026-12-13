using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PushpakClasses.Domain.Entities;

namespace PushpakClasses.Infrastructure.Persistence.Configurations;

public class ChatStarredMessageConfiguration : IEntityTypeConfiguration<ChatStarredMessage>
{
    public void Configure(EntityTypeBuilder<ChatStarredMessage> builder)
    {
        builder.ToTable("ChatStarredMessages");

        builder.HasKey(s => new { s.UserId, s.MessageId });

        builder.Property(s => s.StarredAtUtc)
            .IsRequired();

        builder.HasOne(s => s.Message)
            .WithMany(m => m.StarredByUsers)
            .HasForeignKey(s => s.MessageId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(s => s.User)
            .WithMany()
            .HasForeignKey(s => s.UserId)
            .IsRequired(false)
            .OnDelete(DeleteBehavior.NoAction);
    }
}
