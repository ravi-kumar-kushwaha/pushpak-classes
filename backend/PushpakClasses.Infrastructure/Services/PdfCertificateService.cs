using System.Net;
using Microsoft.EntityFrameworkCore;
using PushpakClasses.Application.Common.Exceptions;
using PushpakClasses.Application.Common.Interfaces;
using QuestPDF.Fluent;
using QuestPDF.Helpers;
using QuestPDF.Infrastructure;

namespace PushpakClasses.Infrastructure.Services;

public class PdfCertificateService : IPdfCertificateService
{
    private const string DeepNavy = "#0F172A";
    private const string RoyalIndigo = "#312E81";
    private const string AccentIndigo = "#4338CA";
    private const string SoftIndigoBg = "#EEF2FF";
    private const string SoftIndigoBorder = "#C7D2FE";
    private const string ParchmentBg = "#FCFBF7";
    private const string AntiqueGold = "#C59B27";
    private const string GoldDark = "#9A7214";
    private const string SlateText = "#475569";
    private const string EmeraldText = "#047857";
    private const string EmeraldBg = "#ECFDF5";
    private const string EmeraldBorder = "#A7F3D0";

    private readonly IPushpakClassesDbContext _context;

    public PdfCertificateService(IPushpakClassesDbContext context)
    {
        _context = context;
        QuestPDF.Settings.License = LicenseType.Community;
    }

    public async Task<(byte[] FileBytes, string FileName)> GenerateCertificateAsync(
        Guid attemptId,
        CancellationToken cancellationToken = default)
    {
        var attempt = await _context.QuizAttempts
            .AsNoTracking()
            .Include(a => a.Quiz)
            .Include(a => a.User)
            .FirstOrDefaultAsync(a => a.Id == attemptId, cancellationToken);

        if (attempt == null)
        {
            throw new AuthException("Quiz attempt not found.", HttpStatusCode.NotFound);
        }

        if (!attempt.Passed)
        {
            throw new AuthException("Certificate is only available for passed quiz attempts.", HttpStatusCode.BadRequest);
        }

        var studentName = string.IsNullOrWhiteSpace(attempt.User?.FullName) ? "Candidate" : attempt.User.FullName.Trim();
        var quizTitle = string.IsNullOrWhiteSpace(attempt.Quiz?.Title) ? "Assessment" : attempt.Quiz.Title.Trim();
        var categoryName = attempt.Quiz == null
            ? null
            : (await _context.Categories
                .AsNoTracking()
                .Where(c => c.Id == attempt.Quiz.CategoryId)
                .Select(c => c.Name)
                .FirstOrDefaultAsync(cancellationToken))?.Trim();
        var issuedDate = (attempt.SubmittedAtUtc ?? attempt.EndsAtUtc).ToString("MMMM dd, yyyy");
        var certificateId = attempt.Id.ToString()[..8].ToUpperInvariant();
        var attemptRef = attempt.Id.ToString("N")[..12].ToUpperInvariant();
        var scoreText = $"{attempt.Score:0.##} / {attempt.TotalMarks}";
        var percentValue = attempt.Percent;
        var percentText = $"{percentValue:0.##}%";
        var distinctionLabel = percentValue >= 90m ? "PASSED • DISTINCTION" : "PASSED";

        var document = CreateCertificateDocument(
            studentName,
            quizTitle,
            categoryName,
            scoreText,
            percentText,
            distinctionLabel,
            issuedDate,
            certificateId,
            attemptRef);

        var pdfBytes = document.GeneratePdf();
        var sanitizedQuizTitle = string.Join("_", quizTitle.Split(Path.GetInvalidFileNameChars())).Replace(" ", "_");
        var fileName = $"Certificate_{sanitizedQuizTitle}_{certificateId}.pdf";

        return (pdfBytes, fileName);
    }

    public static Document CreateCertificateDocument(
        string studentName,
        string quizTitle,
        string? categoryName,
        string scoreText,
        string percentText,
        string distinctionLabel,
        string issuedDate,
        string certificateId,
        string attemptRef)
    {
        return Document.Create(container =>
        {
            container.Page(page =>
            {
                page.Size(PageSizes.A4.Landscape());
                page.Margin(18);
                page.PageColor(DeepNavy);
                page.DefaultTextStyle(x => x.FontSize(11).FontFamily("Lato").FontColor(DeepNavy));

                page.Content()
                    .Background(ParchmentBg)
                    .Border(2.5f)
                    .BorderColor(AntiqueGold)
                    .Padding(7)
                    .Border(1f)
                    .BorderColor(RoyalIndigo)
                    .Layers(layers =>
                    {
                        // Subtle watermark crest and corner guilloche filigree beneath content
                        layers.Layer()
                            .AlignCenter()
                            .AlignMiddle()
                            .Width(280)
                            .Height(280)
                            .Svg(BuildWatermarkCrestSvg());

                        layers.Layer()
                            .AlignTop()
                            .AlignLeft()
                            .Padding(6)
                            .Width(38)
                            .Height(38)
                            .Svg(BuildCornerOrnamentSvg(0));

                        layers.Layer()
                            .AlignTop()
                            .AlignRight()
                            .Padding(6)
                            .Width(38)
                            .Height(38)
                            .Svg(BuildCornerOrnamentSvg(90));

                        layers.Layer()
                            .AlignBottom()
                            .AlignRight()
                            .Padding(6)
                            .Width(38)
                            .Height(38)
                            .Svg(BuildCornerOrnamentSvg(180));

                        layers.Layer()
                            .AlignBottom()
                            .AlignLeft()
                            .Padding(6)
                            .Width(38)
                            .Height(38)
                            .Svg(BuildCornerOrnamentSvg(270));

                        // Primary certificate content
                        layers.PrimaryLayer()
                            .PaddingHorizontal(34)
                            .PaddingVertical(20)
                            .Column(col =>
                            {
                                // 1. Top Institution Header Bar
                                col.Item().Row(row =>
                                {
                                    row.AutoItem().Width(42).Height(42).Svg(BuildInstitutionCrestSvg());

                                    row.RelativeItem().PaddingLeft(12).AlignMiddle().Column(brandCol =>
                                    {
                                        brandCol.Item().Text("PUSHPAKCLASSES")
                                            .FontSize(17)
                                            .Bold()
                                            .LetterSpacing(0.12f)
                                            .FontColor(RoyalIndigo);
                                        brandCol.Item().Text("CENTER FOR COMPETITIVE EXAMINATIONS & DIGITAL ASSESSMENT")
                                            .FontSize(7.5f)
                                            .SemiBold()
                                            .LetterSpacing(0.08f)
                                            .FontColor(GoldDark);
                                    });

                                    row.AutoItem().AlignMiddle()
                                        .Background(SoftIndigoBg)
                                        .Border(0.8f)
                                        .BorderColor(SoftIndigoBorder)
                                        .PaddingHorizontal(10)
                                        .PaddingVertical(5)
                                        .Column(credCol =>
                                        {
                                            credCol.Item().AlignRight().Text("VERIFIED CREDENTIAL")
                                                .FontSize(7.5f)
                                                .Bold()
                                                .LetterSpacing(0.08f)
                                                .FontColor(AccentIndigo);
                                            credCol.Item().AlignRight().Text($"ID: PK-{certificateId}")
                                                .FontSize(8.5f)
                                                .SemiBold()
                                                .FontColor(DeepNavy);
                                        });
                                });

                                // Ornamental gold-indigo divider
                                col.Item().PaddingTop(10).AlignCenter().Width(700).Height(12).Svg(BuildOrnamentalDividerSvg());

                                // 2. Certificate Title
                                col.Item().PaddingTop(8).AlignCenter().Text("CERTIFICATE OF ACHIEVEMENT")
                                    .FontSize(23)
                                    .Bold()
                                    .LetterSpacing(0.14f)
                                    .FontColor(RoyalIndigo);

                                col.Item().PaddingTop(6).AlignCenter().Text("This prestigious credential is proudly presented to")
                                    .FontSize(12)
                                    .Italic()
                                    .FontColor(SlateText);

                                // 3. Recipient Name with Prestige Underline
                                col.Item().PaddingTop(10).AlignCenter().Text(studentName)
                                    .FontSize(32)
                                    .Bold()
                                    .FontColor(DeepNavy);

                                col.Item().PaddingTop(4).AlignCenter().Width(340).Height(2).Background(AntiqueGold);

                                // 4. Recognition & Quiz Title
                                col.Item().PaddingTop(12).AlignCenter().Text("for demonstrating excellence and successfully completing the proctored examination")
                                    .FontSize(11.5f)
                                    .FontColor(SlateText);

                                col.Item().PaddingTop(9).AlignCenter()
                                    .Background(SoftIndigoBg)
                                    .Border(1f)
                                    .BorderColor(SoftIndigoBorder)
                                    .PaddingHorizontal(24)
                                    .PaddingVertical(8)
                                    .Column(quizBox =>
                                    {
                                        quizBox.Item().AlignCenter().Text(quizTitle)
                                            .FontSize(16)
                                            .Bold()
                                            .FontColor(RoyalIndigo);

                                        if (!string.IsNullOrWhiteSpace(categoryName))
                                        {
                                            quizBox.Item().PaddingTop(2).AlignCenter().Text($"Discipline: {categoryName}")
                                                .FontSize(9.5f)
                                                .SemiBold()
                                                .FontColor(AccentIndigo);
                                        }
                                    });

                                // 5. Structured Score & Merit Strip
                                col.Item().PaddingTop(14).AlignCenter().Width(500)
                                    .Border(0.8f)
                                    .BorderColor("#CBD5E1")
                                    .Background(Colors.White)
                                    .Row(metrics =>
                                    {
                                        metrics.RelativeItem().PaddingVertical(8).PaddingHorizontal(10).Column(m =>
                                        {
                                            m.Item().AlignCenter().Text("FINAL SCORE")
                                                .FontSize(7.5f).SemiBold().LetterSpacing(0.08f).FontColor(SlateText);
                                            m.Item().PaddingTop(2).AlignCenter().Text(scoreText)
                                                .FontSize(13).Bold().FontColor(DeepNavy);
                                        });

                                        metrics.AutoItem().Width(0.8f).Background("#E2E8F0");

                                        metrics.RelativeItem().PaddingVertical(8).PaddingHorizontal(10).Column(m =>
                                        {
                                            m.Item().AlignCenter().Text("ACCURACY")
                                                .FontSize(7.5f).SemiBold().LetterSpacing(0.08f).FontColor(SlateText);
                                            m.Item().PaddingTop(2).AlignCenter().Text(percentText)
                                                .FontSize(13).Bold().FontColor(AccentIndigo);
                                        });

                                        metrics.AutoItem().Width(0.8f).Background("#E2E8F0");

                                        metrics.RelativeItem()
                                            .Background(EmeraldBg)
                                            .PaddingVertical(8)
                                            .PaddingHorizontal(10)
                                            .Column(m =>
                                            {
                                                m.Item().AlignCenter().Text("STANDING")
                                                    .FontSize(7.5f).SemiBold().LetterSpacing(0.08f).FontColor(EmeraldText);
                                                m.Item().PaddingTop(2).AlignCenter().Text(distinctionLabel)
                                                    .FontSize(10.5f).Bold().FontColor(EmeraldText);
                                            });
                                    });

                                col.Item().PaddingTop(14);

                                // 6. Authentic Signature, Embossed Gold Foil Seal & Verification Footer
                                col.Item().Row(footer =>
                                {
                                    // Left: Signature & Academic Authority
                                    footer.RelativeItem().AlignBottom().Column(sig =>
                                    {
                                        sig.Item().Width(145).Height(34).Svg(BuildSignatureSvg());
                                        sig.Item().Width(175).Height(1).Background("#94A3B8");
                                        sig.Item().PaddingTop(4).Text("Controller of Examinations")
                                            .FontSize(10).Bold().FontColor(DeepNavy);
                                        sig.Item().Text("PushpakClasses Academic Board")
                                            .FontSize(8.5f).FontColor(SlateText);
                                    });

                                    // Center: Gold Foil Embossed Seal with Ribbons
                                    footer.AutoItem().PaddingHorizontal(16).AlignCenter().AlignBottom()
                                        .Width(94).Height(98).Svg(BuildGoldFoilSealSvg());

                                    // Right: Date, Reference & Security Micro-stamp
                                    footer.RelativeItem().AlignBottom().AlignRight().Column(meta =>
                                    {
                                        meta.Item().AlignRight().Text("DATE OF ISSUANCE")
                                            .FontSize(7.5f).SemiBold().LetterSpacing(0.08f).FontColor(SlateText);
                                        meta.Item().AlignRight().Text(issuedDate)
                                            .FontSize(10.5f).Bold().FontColor(DeepNavy);
                                        meta.Item().PaddingTop(6).Width(175).Height(1).Background("#94A3B8");
                                        meta.Item().PaddingTop(4).AlignRight().Text($"Certificate No: PK-{certificateId}")
                                            .FontSize(8.5f).SemiBold().FontColor(RoyalIndigo);
                                        meta.Item().AlignRight().Text($"Attempt Ref: {attemptRef}  •  Verified Online")
                                            .FontSize(7.5f).FontColor(SlateText);
                                    });
                                });
                            });
                    });
            });
        });
    }

    private static string BuildInstitutionCrestSvg() => """
        <svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <linearGradient id="crestGrad" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#312E81"/>
              <stop offset="100%" stop-color="#4F46E5"/>
            </linearGradient>
          </defs>
          <path d="M32 4 L56 12 V30 C56 45 45 55 32 60 C19 55 8 45 8 30 V12 Z" fill="url(#crestGrad)" stroke="#C59B27" stroke-width="2.5"/>
          <path d="M32 9 L51 15.5 V30 C51 42 42 50 32 54.5 C22 50 13 42 13 30 V15.5 Z" fill="none" stroke="#FDE68A" stroke-width="0.9" opacity="0.7"/>
          <path d="M18 27 L32 20 L46 27 L32 34 Z" fill="#FDE68A"/>
          <path d="M23 30.5 V38 C23 41 27 43 32 43 C37 43 41 41 41 38 V30.5 L32 35 Z" fill="#FFFFFF" opacity="0.95"/>
          <line x1="44" y1="28" x2="44" y2="39" stroke="#FDE68A" stroke-width="2" stroke-linecap="round"/>
        </svg>
        """;

    private static string BuildWatermarkCrestSvg() => """
        <svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg">
          <g opacity="0.045" fill="none" stroke="#312E81">
            <circle cx="100" cy="100" r="88" stroke-width="3" stroke-dasharray="6 4"/>
            <circle cx="100" cy="100" r="72" stroke-width="1.5"/>
            <path d="M100 30 L152 50 V98 C152 135 128 160 100 172 C72 160 48 135 48 98 V50 Z" fill="#312E81" stroke="none"/>
            <path d="M68 88 L100 72 L132 88 L100 104 Z" fill="#FFFFFF" stroke="none"/>
          </g>
        </svg>
        """;

    private static string BuildCornerOrnamentSvg(int rotationDegrees) => $"""
        <svg viewBox="0 0 40 40" xmlns="http://www.w3.org/2000/svg">
          <g transform="rotate({rotationDegrees} 20 20)" stroke="#C59B27" stroke-width="1.5" fill="none">
            <path d="M4 34 V4 H34 M10 22 V10 H22"/>
            <circle cx="4" cy="4" r="2.8" fill="#312E81" stroke="none"/>
            <circle cx="10" cy="10" r="1.4" fill="#C59B27" stroke="none"/>
          </g>
        </svg>
        """;

    private static string BuildOrnamentalDividerSvg() => """
        <svg viewBox="0 0 700 14" preserveAspectRatio="none" xmlns="http://www.w3.org/2000/svg">
          <line x1="0" y1="7" x2="322" y2="7" stroke="#C59B27" stroke-width="1" opacity="0.85"/>
          <line x1="378" y1="7" x2="700" y2="7" stroke="#C59B27" stroke-width="1" opacity="0.85"/>
          <polygon points="350,1 358,7 350,13 342,7" fill="#312E81" stroke="#C59B27" stroke-width="1"/>
          <circle cx="332" cy="7" r="2" fill="#C59B27"/>
          <circle cx="368" cy="7" r="2" fill="#C59B27"/>
        </svg>
        """;

    private static string BuildSignatureSvg() => """
        <svg viewBox="0 0 220 54" xmlns="http://www.w3.org/2000/svg">
          <path d="M14 40 C22 10, 38 6, 30 34 C26 46, 40 20, 48 26 C52 29, 49 36, 58 28 C64 22, 68 18, 72 28 C75 34, 82 22, 92 25 C98 27, 102 10, 106 8 C108 16, 98 38, 108 32 C116 27, 122 21, 130 27 C136 31, 142 20, 154 24 C166 28, 180 22, 202 16" fill="none" stroke="#1E1B4B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M18 44 C70 36, 132 32, 194 31" fill="none" stroke="#312E81" stroke-width="1" stroke-linecap="round" opacity="0.7"/>
        </svg>
        """;

    private static string BuildGoldFoilSealSvg() => """
        <svg viewBox="0 0 120 128" xmlns="http://www.w3.org/2000/svg">
          <defs>
            <radialGradient id="goldSeal" cx="38%" cy="32%" r="70%">
              <stop offset="0%" stop-color="#FEF3C7"/>
              <stop offset="45%" stop-color="#EAB308"/>
              <stop offset="85%" stop-color="#B45309"/>
              <stop offset="100%" stop-color="#92400E"/>
            </radialGradient>
            <linearGradient id="ribbonGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stop-color="#312E81"/>
              <stop offset="100%" stop-color="#1E1B4B"/>
            </linearGradient>
          </defs>
          <!-- Ribbon tails -->
          <polygon points="36,78 52,78 46,122 36,112 26,122" fill="url(#ribbonGrad)" stroke="#C59B27" stroke-width="1"/>
          <polygon points="68,78 84,78 94,122 84,112 74,122" fill="url(#ribbonGrad)" stroke="#C59B27" stroke-width="1"/>
          <!-- Serrated starburst outer seal -->
          <polygon points="60,4 67,11 76,6 80,15 90,13 91,23 101,24 98,34 107,38 102,47 109,54 101,61 105,70 96,73 97,83 87,83 85,93 75,89 70,98 60,92 50,98 45,89 35,93 33,83 23,83 24,73 15,70 19,61 11,54 18,47 13,38 22,34 19,24 29,23 30,13 40,15 44,6 53,11" fill="url(#goldSeal)" stroke="#78350F" stroke-width="1.2"/>
          <!-- Inner rings -->
          <circle cx="60" cy="51" r="34" fill="none" stroke="#FEF9C3" stroke-width="1.2" opacity="0.9"/>
          <circle cx="60" cy="51" r="28" fill="#1E1B4B" stroke="#FDE68A" stroke-width="1.3"/>
          <!-- Center star & text -->
          <polygon points="60,33 63,40 71,40 65,45 67,52 60,48 53,52 55,45 49,40 57,40" fill="#FDE68A"/>
          <text x="60" y="64" text-anchor="middle" font-family="Lato, sans-serif" font-size="7" font-weight="bold" fill="#FEF3C7" letter-spacing="1.2">VERIFIED</text>
          <text x="60" y="72" text-anchor="middle" font-family="Lato, sans-serif" font-size="5.2" fill="#FDE68A" letter-spacing="0.8">EXCELLENCE</text>
        </svg>
        """;
}
