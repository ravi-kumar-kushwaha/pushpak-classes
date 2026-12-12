using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PushpakClasses.Domain.Entities;

namespace PushpakClasses.Infrastructure.Persistence.Configurations;

public class ChatGroupPhotoConfiguration : IEntityTypeConfiguration<ChatGroupPhoto>
{
    public void Configure(EntityTypeBuilder<ChatGroupPhoto> builder)
    {
        builder.ToTable("ChatGroupPhotos");

        builder.HasKey(p => p.ConversationId);

        builder.Property(p => p.ContentType)
            .HasMaxLength(100)
            .IsRequired();

        builder.Property(p => p.Data)
            .IsRequired();

        builder.Property(p => p.UpdatedAtUtc)
            .IsRequired();

        builder.HasOne(p => p.Conversation)
            .WithOne(c => c.GroupPhoto)
            .HasForeignKey<ChatGroupPhoto>(p => p.ConversationId)
            .OnDelete(DeleteBehavior.Cascade);
    }
}
