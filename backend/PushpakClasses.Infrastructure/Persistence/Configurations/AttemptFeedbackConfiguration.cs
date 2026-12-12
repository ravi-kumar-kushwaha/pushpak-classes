using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;
using PushpakClasses.Domain.Entities;

namespace PushpakClasses.Infrastructure.Persistence.Configurations;

public class AttemptFeedbackConfiguration : IEntityTypeConfiguration<AttemptFeedback>
{
    public void Configure(EntityTypeBuilder<AttemptFeedback> builder)
    {
        builder.ToTable("AttemptFeedbacks");

        builder.HasKey(f => f.Id);

        builder.Property(f => f.Rating)
            .IsRequired();

        builder.Property(f => f.Difficulty)
            .HasMaxLength(50);

        builder.Property(f => f.Comment)
            .HasMaxLength(1500);

        builder.Property(f => f.CreatedAtUtc)
            .IsRequired();

        builder.HasOne(f => f.Attempt)
            .WithOne(a => a.Feedback)
            .HasForeignKey<AttemptFeedback>(f => f.AttemptId)
            .OnDelete(DeleteBehavior.Cascade);

        builder.HasOne(f => f.Quiz)
            .WithMany()
            .HasForeignKey(f => f.QuizId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasOne(f => f.User)
            .WithMany()
            .HasForeignKey(f => f.UserId)
            .OnDelete(DeleteBehavior.Restrict);

        builder.HasIndex(f => f.AttemptId)
            .IsUnique();

        builder.HasIndex(f => new { f.QuizId, f.Rating });
        builder.HasIndex(f => f.CreatedAtUtc);
    }
}
