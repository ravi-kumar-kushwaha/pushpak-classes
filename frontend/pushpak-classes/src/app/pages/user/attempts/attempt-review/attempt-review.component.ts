import { Component, inject, OnInit, OnDestroy, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterModule, RouterLink } from '@angular/router';
import { AttemptService } from '../../../../core/services/attempt.service';
import { ToastService } from '../../../../core/services/toast.service';
import { AttemptFeedbackDto, AttemptReviewDto, FeedbackDifficulty, OptionReviewDto } from '../../../../core/models/report.models';

@Component({
  selector: 'app-attempt-review',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, RouterLink],
  template: `
    <div class="container-fluid px-0 px-sm-2">
      <!-- Title & Back link -->
      <div class="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3 mb-4">
        <div>
          <a routerLink="/user/attempts" class="text-decoration-none text-muted small d-inline-flex align-items-center gap-1 mb-1">
            <i class="bi bi-arrow-left"></i> Back to Attempts History
          </a>
          <h2 class="fw-bold mb-0">Examination Result & Review</h2>
        </div>
        @if (review()?.passed) {
          <button 
            type="button" 
            class="btn btn-success d-flex align-items-center gap-2 px-3 py-2" 
            [disabled]="isDownloadingCert()"
            (click)="downloadCertificate()">
            @if (isDownloadingCert()) {
              <span class="spinner-border spinner-border-sm me-1" role="status"></span>
            } @else {
              <i class="bi bi-award-fill fs-5"></i>
            }
            <span class="fw-semibold">Download Certificate (PDF)</span>
          </button>
        }
      </div>

      <!-- Loading State -->
      @if (isLoading()) {
        <div class="text-center py-5">
          <div class="spinner-border text-primary" role="status">
            <span class="visually-hidden">Loading review...</span>
          </div>
          <p class="text-muted mt-2">Loading assessment details...</p>
        </div>
      } @else if (isInProgressError()) {
        <!-- Attempt Still In Progress Guard -->
        <div class="card border-0 shadow-sm text-center py-5">
          <div class="card-body">
            <i class="bi bi-clock-history fs-1 text-warning d-block mb-3"></i>
            <h4 class="fw-bold">Assessment In Progress</h4>
            <p class="text-muted mb-4">
              Detailed question review and scores are only accessible after your exam has been submitted.
            </p>
            <a [routerLink]="['/user/attempts', attemptId, 'play']" class="btn btn-primary px-4 py-2">
              <i class="bi bi-play-circle-fill me-1"></i> Continue / Resume Exam
            </a>
          </div>
        </div>
      } @else if (review(); as r) {
        <!-- Pending Scoring Notice Banner -->
        @if (isScoringPending()) {
          <div class="alert alert-info border-0 shadow-sm d-flex flex-wrap align-items-center gap-3 mb-4 p-3 rounded-3" role="alert">
            <div class="spinner-border spinner-border-sm text-primary flex-shrink-0" role="status"></div>
            <div class="flex-grow-1">
              <strong class="d-block mb-1">Result is being calculated...</strong>
              <span class="small">The automated scoring engine is finalizing your answers and marks. This page will automatically update in real-time.</span>
            </div>
            <button class="btn btn-sm btn-outline-primary ms-auto" (click)="loadReview(false)">
              <i class="bi bi-arrow-clockwise me-1"></i> Refresh Now
            </button>
          </div>
        }

        <!-- Summary Score Banner Card -->
        <div class="card border-0 shadow-sm mb-4">
          <div class="card-body p-3 p-md-4">
            <div class="row align-items-center g-4">
              <!-- Result Icon & Status -->
              <div class="col-12 col-md-4 text-center border-end-md">
                @if (isScoringPending()) {
                  <div class="d-inline-flex align-items-center justify-content-center rounded-circle p-4 mb-2 shadow-sm bg-warning-subtle text-warning" style="width: 90px; height: 90px;">
                    <i class="bi bi-hourglass-split fs-1"></i>
                  </div>
                  <h3 class="fw-bold mb-0 text-warning">CALCULATING</h3>
                  <span class="badge bg-warning text-dark mt-1">{{ r.status }}</span>
                } @else {
                  <div class="d-inline-flex align-items-center justify-content-center rounded-circle p-4 mb-2 shadow-sm score-orb"
                    [ngClass]="r.passed ? 'bg-success-subtle text-success' : 'bg-danger-subtle text-danger'" 
                    style="width: 90px; height: 90px;">
                    <i class="bi fs-1" [ngClass]="r.passed ? 'bi-check-circle-fill' : 'bi-x-circle-fill'"></i>
                  </div>
                  <h3 class="fw-bold mb-0" [ngClass]="r.passed ? 'text-success' : 'text-danger'">
                    {{ r.passed ? 'PASSED' : 'FAILED' }}
                  </h3>
                  <span class="badge mt-1" [ngClass]="r.passed ? 'bg-success' : 'bg-danger'">
                    {{ r.status }}
                  </span>
                }
              </div>

              <!-- Score Details -->
              <div class="col-12 col-md-8">
                <h4 class="fw-bold text-dark mb-3">{{ r.quizTitle }}</h4>
                <div class="row g-3">
                  <div class="col-6 col-sm-3">
                    <div class="text-muted small">Score Achieved</div>
                    <h5 class="fw-bold mb-0">
                      {{ r.score !== null && r.score !== undefined ? r.score : '--' }} / {{ r.totalMarks }}
                    </h5>
                  </div>
                  <div class="col-6 col-sm-3">
                    <div class="text-muted small">Percentage</div>
                    <h5 class="fw-bold mb-0">
                      {{ r.percent !== null && r.percent !== undefined ? (r.percent | number:'1.1-1') + '%' : '--%' }}
                    </h5>
                  </div>
                  <div class="col-6 col-sm-3">
                    <div class="text-muted small">Tab Switches</div>
                    <h5 class="fw-bold mb-0" [class.text-warning]="r.tabSwitchCount > 0">
                      {{ r.tabSwitchCount }}
                    </h5>
                  </div>
                  <div class="col-6 col-sm-3">
                    <div class="text-muted small">Submitted At</div>
                    <h6 class="fw-bold mb-0 text-muted">
                      {{ r.submittedAtUtc ? (r.submittedAtUtc | date:'shortTime') : '--' }}
                    </h6>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <!-- Post-Test Candidate Feedback Card -->
        @if (!isScoringPending()) {
          <div class="card border-0 shadow-sm feedback-card mb-4 overflow-hidden rise-in">
            <div class="card-body p-3 p-sm-4">
              @if (activeFeedback(); as fb) {
                <div class="d-flex flex-column flex-md-row justify-content-between align-items-start align-items-md-center gap-3">
                  <div>
                    <div class="d-inline-flex align-items-center gap-2 px-2 py-1 rounded-pill bg-success bg-opacity-10 text-success small fw-semibold mb-2">
                      <i class="bi bi-check-circle-fill"></i> Feedback Submitted
                    </div>
                    <h5 class="fw-bold mb-1">Thank you for sharing your test experience!</h5>
                    <div class="d-flex flex-wrap align-items-center gap-2 mt-2">
                      <div class="d-inline-flex align-items-center gap-1" aria-label="Submitted rating">
                        @for (star of starScale; track star) {
                          <i class="bi fs-5" [ngClass]="star <= fb.rating ? 'bi-star-fill text-warning' : 'bi-star text-muted opacity-50'"></i>
                        }
                        <span class="ms-1 fw-bold text-dark small">{{ fb.rating }}/5</span>
                      </div>
                      @if (fb.difficulty) {
                        <span class="badge rounded-pill bg-primary bg-opacity-10 text-primary border border-primary border-opacity-25 px-3 py-1">
                          Difficulty: {{ formatDifficultyLabel(fb.difficulty) }}
                        </span>
                      }
                    </div>
                    @if (fb.comment) {
                      <p class="text-muted small mb-0 mt-2 fst-italic">"{{ fb.comment }}"</p>
                    }
                  </div>
                </div>
              } @else {
                <div class="d-flex flex-column flex-lg-row justify-content-between gap-4">
                  <div class="flex-grow-1">
                    <div class="d-flex align-items-center gap-2 mb-1">
                      <span class="badge rounded-pill bg-primary bg-opacity-10 text-primary px-2 py-1">
                        <i class="bi bi-chat-heart-fill me-1"></i>Quick Feedback
                      </span>
                      <span class="small text-muted">Takes 15 seconds</span>
                    </div>
                    <h5 class="fw-bold mb-1">How was your experience with this test?</h5>
                    <p class="text-muted small mb-3">Help our instructors fine-tune question clarity, difficulty, and pacing.</p>

                    <!-- Star Rating -->
                    <div class="mb-3">
                      <label class="form-label small fw-semibold text-uppercase text-muted mb-1 d-block">Overall Rating</label>
                      <div class="d-flex flex-wrap align-items-center gap-2">
                        <div class="d-inline-flex align-items-center gap-1" (mouseleave)="hoveredRating.set(0)">
                          @for (star of starScale; track star) {
                            <button
                              type="button"
                              class="btn btn-sm p-1 border-0 bg-transparent star-btn"
                              [class.star-active]="star <= (hoveredRating() || selectedRating())"
                              [attr.aria-label]="'Rate ' + star + ' out of 5 stars'"
                              (mouseenter)="hoveredRating.set(star)"
                              (click)="selectedRating.set(star)">
                              <i class="bi fs-3" [ngClass]="star <= (hoveredRating() || selectedRating()) ? 'bi-star-fill text-warning' : 'bi-star text-muted'"></i>
                            </button>
                          }
                        </div>
                        @if (hoveredRating() || selectedRating()) {
                          <span class="badge bg-warning bg-opacity-10 text-dark fw-semibold px-2 py-1">
                            {{ getRatingLabel(hoveredRating() || selectedRating()) }}
                          </span>
                        }
                      </div>
                    </div>

                    <!-- Perceived Difficulty -->
                    <div class="mb-3">
                      <label class="form-label small fw-semibold text-uppercase text-muted mb-1 d-block">Test Difficulty (Optional)</label>
                      <div class="d-flex flex-wrap gap-2">
                        @for (opt of difficultyOptions; track opt.value) {
                          <button
                            type="button"
                            class="btn btn-sm rounded-pill px-3 py-1 difficulty-pill"
                            [ngClass]="selectedDifficulty() === opt.value ? 'btn-primary shadow-sm' : 'btn-outline-secondary'"
                            (click)="toggleDifficulty(opt.value)">
                            <i class="bi me-1" [ngClass]="opt.icon"></i>{{ opt.label }}
                          </button>
                        }
                      </div>
                    </div>
                  </div>

                  <!-- Comment & Submit -->
                  <div class="feedback-comment-col">
                    <label for="feedbackComment" class="form-label small fw-semibold text-uppercase text-muted mb-1">Suggestions or Comments (Optional)</label>
                    <textarea
                      id="feedbackComment"
                      class="form-control mb-2"
                      rows="3"
                      maxlength="1500"
                      placeholder="Share anything about question quality, explanations, or exam timer..."
                      [ngModel]="feedbackComment()"
                      (ngModelChange)="feedbackComment.set($event)"></textarea>
                    <div class="d-flex justify-content-between align-items-center gap-2">
                      <small class="text-muted">{{ feedbackComment().length }}/1500</small>
                      <button
                        type="button"
                        class="btn btn-primary px-4 d-inline-flex align-items-center gap-2"
                        [disabled]="selectedRating() < 1 || isSubmittingFeedback()"
                        (click)="submitFeedback()">
                        @if (isSubmittingFeedback()) {
                          <span class="spinner-border spinner-border-sm" role="status"></span>
                          <span>Submitting...</span>
                        } @else {
                          <i class="bi bi-send-fill"></i>
                          <span>Submit Feedback</span>
                        }
                      </button>
                    </div>
                  </div>
                </div>
              }
            </div>
          </div>
        }

        <!-- Question Breakdown Header -->
        <div class="d-flex flex-wrap justify-content-between align-items-center gap-2 mb-3">
          <h5 class="fw-bold mb-0 d-flex align-items-center gap-2">
            <i class="bi bi-list-check text-primary"></i>
            <span>Detailed Question Review ({{ r.questions.length }} Questions)</span>
          </h5>
          <!-- Language Switcher -->
          <div class="btn-group btn-group-sm shadow-sm" role="group" aria-label="Language Toggle">
            <button 
              type="button" 
              class="btn py-1 px-3 fw-semibold" 
              [ngClass]="selectedLanguage() === 'en' ? 'btn-primary' : 'btn-outline-secondary'"
              (click)="setLanguage('en')">
              English
            </button>
            <button 
              type="button" 
              class="btn py-1 px-3 fw-semibold" 
              [ngClass]="selectedLanguage() === 'hi' ? 'btn-primary' : 'btn-outline-secondary'"
              (click)="setLanguage('hi')">
              हिंदी
            </button>
          </div>
        </div>

        <!-- Questions List -->
        <div class="d-flex flex-column gap-3 mb-5">
          @for (q of r.questions; track q.questionId; let idx = $index) {
            <div class="card border-0 shadow-sm">
              <div class="card-header bg-white py-3 border-bottom d-flex justify-content-between align-items-center">
                <div class="d-flex align-items-center gap-2">
                  <span class="badge rounded-pill" [ngClass]="q.isCorrect ? 'bg-success' : 'bg-danger'">
                    Q{{ idx + 1 }}
                  </span>
                  <span class="badge bg-light text-secondary border">
                    {{ q.type }}
                  </span>
                </div>
                <div class="fw-semibold small">
                  Marks: 
                  <span [ngClass]="q.isCorrect ? 'text-success' : 'text-danger'">
                    {{ q.marksAwarded }}
                  </span> / {{ q.marks }}
                </div>
              </div>

              <div class="card-body p-3 p-md-4">
                <h6 class="fw-semibold text-dark mb-3 lh-base">{{ getQuestionText(q) }}</h6>

                <!-- Options Review -->
                <div class="d-flex flex-column gap-2">
                  @for (opt of q.options; track opt.optionId) {
                    <div 
                      class="option-review-card p-3 rounded-3 border d-flex flex-wrap align-items-center justify-content-between gap-2"
                      [ngClass]="getOptionClass(opt)">
                      
                      <div class="d-flex align-items-start align-items-sm-center gap-2 gap-sm-3 min-w-0">
                        <i class="bi fs-5 flex-shrink-0" [ngClass]="getOptionIcon(opt)"></i>
                        <span class="text-dark">{{ getOptionText(opt) }}</span>
                      </div>

                      <div class="ms-auto">
                        @if (opt.isCorrect && isStudentSelected(opt)) {
                          <span class="badge bg-success">
                            <i class="bi bi-check-lg me-1"></i> Correct Choice
                          </span>
                        } @else if (opt.isCorrect && !isStudentSelected(opt)) {
                          <span class="badge bg-success-subtle text-success border border-success">
                            Correct Answer
                          </span>
                        } @else if (!opt.isCorrect && isStudentSelected(opt)) {
                          <span class="badge bg-danger">
                            <i class="bi bi-x-lg me-1"></i> Your Incorrect Choice
                          </span>
                        }
                      </div>
                    </div>
                  }
                </div>
              </div>
            </div>
          }
        </div>
      }
    </div>
  `,
  styles: [`
    @media (min-width: 768px) {
      .border-end-md {
        border-right: 1px solid #e2e8f0;
      }
    }
    .score-orb {
      animation: scorePop 0.5s cubic-bezier(0.22, 1, 0.36, 1);
    }
    @keyframes scorePop {
      0% { opacity: 0; transform: scale(0.65) rotate(-10deg); }
      65% { opacity: 1; transform: scale(1.08) rotate(2deg); }
      100% { opacity: 1; transform: scale(1) rotate(0); }
    }
    .option-review-card {
      transition: transform 0.16s ease, box-shadow 0.16s ease;
    }
    .option-review-card:hover {
      transform: translateX(2px);
    }
    .option-review-card.correct-selected {
      background-color: #ecfdf5;
      border-color: #10b981 !important;
    }
    .option-review-card.correct-unselected {
      background-color: #f0fdf4;
      border-color: #86efac !important;
    }
    .option-review-card.incorrect-selected {
      background-color: #fef2f2;
      border-color: #ef4444 !important;
    }
    .option-review-card.neutral {
      background-color: #fff;
    }
    .feedback-card {
      background: linear-gradient(135deg, rgba(79, 70, 229, 0.04) 0%, rgba(255, 255, 255, 0.98) 55%, rgba(16, 185, 129, 0.04) 100%);
      border: 1px solid rgba(79, 70, 229, 0.14) !important;
    }
    .star-btn {
      transition: transform 0.16s cubic-bezier(0.22, 1, 0.36, 1);
      line-height: 1;
    }
    .star-btn:hover, .star-btn.star-active {
      transform: scale(1.16);
    }
    .difficulty-pill {
      transition: transform 0.15s ease, box-shadow 0.15s ease;
    }
    .difficulty-pill:hover {
      transform: translateY(-1px);
    }
    .feedback-comment-col {
      min-width: 0;
      width: 100%;
    }
    @media (min-width: 992px) {
      .feedback-comment-col {
        max-width: 420px;
      }
    }
  `]
})
export class AttemptReviewComponent implements OnInit, OnDestroy {
  private route = inject(ActivatedRoute);
  private attemptService = inject(AttemptService);
  private toastService = inject(ToastService);

  attemptId: string = '';
  review = signal<AttemptReviewDto | null>(null);
  isLoading = signal(true);
  isInProgressError = signal(false);
  isDownloadingCert = signal(false);
  selectedLanguage = signal<'en' | 'hi'>((typeof localStorage !== 'undefined' && localStorage.getItem('pushpak_exam_lang') === 'hi') ? 'hi' : 'en');

  // Post-test feedback state
  readonly starScale = [1, 2, 3, 4, 5];
  readonly difficultyOptions: { value: FeedbackDifficulty; label: string; icon: string }[] = [
    { value: 'Easy', label: 'Easy', icon: 'bi-emoji-smile' },
    { value: 'Balanced', label: 'Balanced', icon: 'bi-sliders' },
    { value: 'Challenging', label: 'Challenging', icon: 'bi-lightning-charge' },
    { value: 'TooHard', label: 'Too Hard', icon: 'bi-exclamation-diamond' }
  ];
  selectedRating = signal(0);
  hoveredRating = signal(0);
  selectedDifficulty = signal<FeedbackDifficulty | null>(null);
  feedbackComment = signal('');
  isSubmittingFeedback = signal(false);
  submittedFeedback = signal<AttemptFeedbackDto | null>(null);
  activeFeedback = computed(() => this.submittedFeedback() ?? this.review()?.feedback ?? null);

  setLanguage(lang: 'en' | 'hi'): void {
    this.selectedLanguage.set(lang);
    try {
      localStorage.setItem('pushpak_exam_lang', lang);
    } catch { }
  }

  getQuestionText(q: any): string {
    if (!q) return '';
    if (this.selectedLanguage() === 'hi') {
      return (q.textHi && q.textHi.trim().length > 0) ? q.textHi : (q.textEn || q.text || '');
    }
    return (q.textEn && q.textEn.trim().length > 0) ? q.textEn : (q.text || q.textHi || '');
  }

  getOptionText(opt: any): string {
    if (!opt) return '';
    if (this.selectedLanguage() === 'hi') {
      return (opt.textHi && opt.textHi.trim().length > 0) ? opt.textHi : (opt.textEn || opt.text || '');
    }
    return (opt.textEn && opt.textEn.trim().length > 0) ? opt.textEn : (opt.text || opt.textHi || '');
  }

  // If scoring is pending (flag from backend or null score), mark as pending
  isScoringPending = computed(() => {
    const r = this.review();
    if (!r) return false;
    return r.isScoringPending === true || r.score === null || r.score === undefined;
  });

  private pollingInterval: any = null;

  ngOnInit(): void {
    this.attemptId = this.route.snapshot.params['id'];
    this.loadReview(true);
  }

  ngOnDestroy(): void {
    this.stopPolling();
  }

  loadReview(showInitialSpinner: boolean = true): void {
    if (showInitialSpinner) {
      this.isLoading.set(true);
    }

    this.attemptService.getReview(this.attemptId).subscribe({
      next: (res) => {
        this.review.set(res);
        this.isLoading.set(false);
        this.isInProgressError.set(false);

        // Check if scoring is pending
        if (this.isScoringPending()) {
          this.startPolling();
        } else {
          this.stopPolling();
        }
      },
      error: (err) => {
        this.isLoading.set(false);
        if (err.status === 400 && err.error?.message?.includes('after submission')) {
          this.isInProgressError.set(true);
        } else {
          this.toastService.showError(err.error?.message || 'Unable to load attempt review.', 'Error');
        }
        this.stopPolling();
      }
    });
  }

  private startPolling(): void {
    if (this.pollingInterval) return;
    this.pollingInterval = setInterval(() => {
      this.attemptService.getReview(this.attemptId).subscribe({
        next: (res) => {
          this.review.set(res);
          if (!this.isScoringPending()) {
            this.stopPolling();
            this.toastService.showSuccess('Assessment evaluation finalized!', 'Grading Complete');
          }
        },
        error: () => this.stopPolling()
      });
    }, 2000);
  }

  private stopPolling(): void {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = null;
    }
  }

  isStudentSelected(opt: OptionReviewDto): boolean {
    return !!(opt.isSelected || opt.isSelectedByStudent);
  }

  getOptionClass(opt: OptionReviewDto): string {
    const selected = this.isStudentSelected(opt);
    if (opt.isCorrect && selected) return 'correct-selected';
    if (opt.isCorrect && !selected) return 'correct-unselected';
    if (!opt.isCorrect && selected) return 'incorrect-selected';
    return 'neutral';
  }

  getOptionIcon(opt: OptionReviewDto): string {
    const selected = this.isStudentSelected(opt);
    if (opt.isCorrect && selected) return 'bi-check-circle-fill text-success';
    if (opt.isCorrect && !selected) return 'bi-check-circle text-success';
    if (!opt.isCorrect && selected) return 'bi-x-circle-fill text-danger';
    return 'bi-circle text-muted';
  }

  downloadCertificate(): void {
    if (this.isDownloadingCert()) return;

    this.isDownloadingCert.set(true);
    this.attemptService.downloadCertificate(this.attemptId).subscribe({
      next: (blob) => {
        this.isDownloadingCert.set(false);
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `PushpakClasses_Certificate_${this.attemptId}.pdf`;
        a.click();
        window.URL.revokeObjectURL(url);
        this.toastService.showSuccess('Official certificate downloaded successfully!', 'Download Complete');
      },
      error: () => {
        this.isDownloadingCert.set(false);
        this.toastService.showError('Unable to download certificate.', 'Error');
      }
    });
  }

  toggleDifficulty(level: FeedbackDifficulty): void {
    this.selectedDifficulty.set(this.selectedDifficulty() === level ? null : level);
  }

  formatDifficultyLabel(level?: string | null): string {
    return level === 'TooHard' ? 'Too Hard' : (level || '');
  }

  getRatingLabel(rating: number): string {
    const labels: Record<number, string> = {
      1: 'Needs Work',
      2: 'Fair',
      3: 'Good',
      4: 'Great',
      5: 'Excellent!'
    };
    return labels[rating] || '';
  }

  submitFeedback(): void {
    if (this.selectedRating() < 1 || this.isSubmittingFeedback() || this.activeFeedback()) return;

    this.isSubmittingFeedback.set(true);
    this.attemptService.submitFeedback(this.attemptId, {
      rating: this.selectedRating(),
      difficulty: this.selectedDifficulty(),
      comment: this.feedbackComment().trim() || null
    }).subscribe({
      next: (fb) => {
        this.isSubmittingFeedback.set(false);
        this.submittedFeedback.set(fb);
        this.toastService.showSuccess('Thank you! Your feedback has been saved.', 'Feedback Submitted');
      },
      error: (err) => {
        this.isSubmittingFeedback.set(false);
        this.toastService.showError(err.error?.message || 'Unable to submit feedback right now.', 'Submission Failed');
      }
    });
  }
}
