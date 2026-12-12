import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { AdminService } from '../../../core/services/admin.service';
import { ToastService } from '../../../core/services/toast.service';
import { AdminQuizDto } from '../../../core/models/admin.models';
import { AdminFeedbackSummaryDto, AttemptFeedbackDto } from '../../../core/models/report.models';
import { PaginatorComponent } from '../../../shared/components/paginator/paginator.component';

@Component({
  selector: 'app-admin-feedback-list',
  standalone: true,
  imports: [CommonModule, RouterModule, RouterLink, FormsModule, PaginatorComponent],
  template: `
    <div class="container-fluid px-0 px-sm-2">
      <!-- Breadcrumb & Header -->
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-4 gap-3">
        <div>
          <nav aria-label="breadcrumb">
            <ol class="breadcrumb mb-1 small">
              <li class="breadcrumb-item"><a routerLink="/admin/dashboard" class="text-decoration-none">Dashboard</a></li>
              <li class="breadcrumb-item active" aria-current="page">Candidate Feedback</li>
            </ol>
          </nav>
          <h2 class="fw-bold mb-0">Candidate Feedback & Ratings</h2>
          <p class="text-muted small mb-0">Post-examination ratings, difficulty pulse, and comments submitted by students</p>
        </div>
        <button type="button" class="btn btn-outline-primary d-inline-flex align-items-center gap-2" (click)="loadFeedbacks()">
          <i class="bi bi-arrow-clockwise"></i> Refresh
        </button>
      </div>

      <!-- Summary KPI Cards -->
      <div class="row g-3 mb-4">
        <div class="col-12 col-sm-4">
          <div class="card border-0 shadow-sm h-100">
            <div class="card-body d-flex align-items-center gap-3 p-3 p-sm-4">
              <div class="rounded-circle bg-primary bg-opacity-10 text-primary d-flex align-items-center justify-content-center flex-shrink-0" style="width: 48px; height: 48px;">
                <i class="bi bi-chat-quote-fill fs-4"></i>
              </div>
              <div class="min-w-0">
                <span class="text-muted small d-block">Total Responses</span>
                <span class="fs-4 fw-bold">{{ summary()?.totalResponses ?? 0 }}</span>
              </div>
            </div>
          </div>
        </div>
        <div class="col-12 col-sm-4">
          <div class="card border-0 shadow-sm h-100">
            <div class="card-body d-flex align-items-center gap-3 p-3 p-sm-4">
              <div class="rounded-circle bg-warning bg-opacity-10 text-warning d-flex align-items-center justify-content-center flex-shrink-0" style="width: 48px; height: 48px;">
                <i class="bi bi-star-fill fs-4"></i>
              </div>
              <div class="min-w-0">
                <span class="text-muted small d-block">Average Rating</span>
                <span class="fs-4 fw-bold">{{ (summary()?.averageRating ?? 0) | number:'1.1-2' }} <span class="fs-6 text-muted fw-normal">/ 5</span></span>
              </div>
            </div>
          </div>
        </div>
        <div class="col-12 col-sm-4">
          <div class="card border-0 shadow-sm h-100">
            <div class="card-body d-flex align-items-center gap-3 p-3 p-sm-4">
              <div class="rounded-circle bg-success bg-opacity-10 text-success d-flex align-items-center justify-content-center flex-shrink-0" style="width: 48px; height: 48px;">
                <i class="bi bi-award-fill fs-4"></i>
              </div>
              <div class="min-w-0">
                <span class="text-muted small d-block">5-Star Reviews</span>
                <span class="fs-4 fw-bold">{{ summary()?.fiveStarCount ?? 0 }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Filter Bar -->
      <div class="card border-0 shadow-sm mb-4">
        <div class="card-body p-3">
          <div class="row g-2 align-items-center">
            <div class="col-12 col-md-4">
              <div class="input-group">
                <span class="input-group-text bg-white border-end-0 text-muted"><i class="bi bi-search"></i></span>
                <input
                  type="text"
                  class="form-control border-start-0"
                  placeholder="Search student, quiz, or comment..."
                  [ngModel]="searchTerm()"
                  (ngModelChange)="searchTerm.set($event)"
                  (keyup.enter)="applyFilters()">
              </div>
            </div>
            <div class="col-12 col-sm-6 col-md-3">
              <select class="form-select" [ngModel]="selectedQuizId()" (ngModelChange)="selectedQuizId.set($event); applyFilters()">
                <option value="">All Quizzes</option>
                @for (q of quizzes(); track q.id) {
                  <option [value]="q.id">{{ q.title }}</option>
                }
              </select>
            </div>
            <div class="col-12 col-sm-6 col-md-3">
              <select class="form-select" [ngModel]="selectedRating()" (ngModelChange)="onRatingChange($event)">
                <option value="">All Star Ratings</option>
                <option value="5">5 Stars</option>
                <option value="4">4 Stars</option>
                <option value="3">3 Stars</option>
                <option value="2">2 Stars</option>
                <option value="1">1 Star</option>
              </select>
            </div>
            <div class="col-12 col-md-2 d-flex gap-2">
              <button type="button" class="btn btn-primary flex-grow-1" (click)="applyFilters()">Filter</button>
              @if (searchTerm() || selectedQuizId() || selectedRating()) {
                <button type="button" class="btn btn-outline-secondary" title="Clear filters" (click)="clearFilters()">
                  <i class="bi bi-x-lg"></i>
                </button>
              }
            </div>
          </div>
        </div>
      </div>

      <!-- Feedback Table / List -->
      <div class="card border-0 shadow-sm overflow-hidden">
        @if (isLoading()) {
          <div class="p-5 text-center">
            <div class="spinner-border text-primary" role="status"></div>
            <p class="text-muted small mt-2 mb-0">Loading candidate feedback...</p>
          </div>
        } @else if (items().length === 0) {
          <div class="p-5 text-center">
            <div class="mb-2 text-muted opacity-50"><i class="bi bi-chat-square-text fs-1"></i></div>
            <h5 class="fw-bold mb-1">No Feedback Submitted Yet</h5>
            <p class="text-muted small mb-0">Candidate post-exam feedback matching your filters will appear here.</p>
          </div>
        } @else {
          <div class="table-responsive">
            <table class="table table-hover align-middle mb-0">
              <thead class="table-light">
                <tr>
                  <th class="ps-3 ps-sm-4" style="min-width: 160px;">Candidate</th>
                  <th style="min-width: 150px;">Quiz</th>
                  <th style="min-width: 130px;">Rating</th>
                  <th style="min-width: 110px;">Difficulty</th>
                  <th style="min-width: 220px;">Comment</th>
                  <th style="min-width: 110px;">Submitted</th>
                  <th class="text-end pe-3 pe-sm-4" style="min-width: 120px;">Attempt</th>
                </tr>
              </thead>
              <tbody>
                @for (fb of items(); track fb.id) {
                  <tr>
                    <td class="ps-3 ps-sm-4">
                      <div class="fw-semibold text-dark">{{ fb.userFullName }}</div>
                      <small class="text-muted d-block text-break">{{ fb.userEmail }}</small>
                    </td>
                    <td>
                      <span class="fw-medium">{{ fb.quizTitle }}</span>
                    </td>
                    <td>
                      <div class="d-inline-flex align-items-center gap-1 text-nowrap">
                        @for (star of starScale; track star) {
                          <i class="bi small" [ngClass]="star <= fb.rating ? 'bi-star-fill text-warning' : 'bi-star text-muted opacity-25'"></i>
                        }
                        <span class="ms-1 small fw-bold">{{ fb.rating }}/5</span>
                      </div>
                    </td>
                    <td>
                      @if (fb.difficulty) {
                        <span class="badge rounded-pill px-2 py-1" [ngClass]="getDifficultyBadgeClass(fb.difficulty)">
                          {{ fb.difficulty === 'TooHard' ? 'Too Hard' : fb.difficulty }}
                        </span>
                      } @else {
                        <span class="text-muted small">—</span>
                      }
                    </td>
                    <td style="max-width: 320px;">
                      @if (fb.comment) {
                        <span class="small text-dark d-block text-break">{{ fb.comment }}</span>
                      } @else {
                        <span class="text-muted small fst-italic">No comment</span>
                      }
                    </td>
                    <td>
                      <small class="text-muted text-nowrap">{{ fb.createdAtUtc | date:'mediumDate' }}</small>
                    </td>
                    <td class="text-end pe-3 pe-sm-4">
                      <a [routerLink]="['/admin/attempts', fb.attemptId]" class="btn btn-sm btn-outline-primary text-nowrap">
                        View Attempt
                      </a>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>

          <app-paginator
            [page]="pageNumber()"
            [pageSize]="pageSize()"
            [totalCount]="totalCount()"
            (pageChange)="onPageChange($event)"
            (pageSizeChange)="onPageSizeChange($event)">
          </app-paginator>
        }
      </div>
    </div>
  `
})
export class AdminFeedbackListComponent implements OnInit {
  private adminService = inject(AdminService);
  private toastService = inject(ToastService);

  readonly starScale = [1, 2, 3, 4, 5];

  summary = signal<AdminFeedbackSummaryDto | null>(null);
  items = signal<AttemptFeedbackDto[]>([]);
  quizzes = signal<AdminQuizDto[]>([]);
  isLoading = signal(true);

  pageNumber = signal(1);
  pageSize = signal(10);
  totalCount = signal(0);

  searchTerm = signal('');
  selectedQuizId = signal('');
  selectedRating = signal('');

  ngOnInit(): void {
    this.loadQuizzes();
    this.loadFeedbacks();
  }

  private loadQuizzes(): void {
    this.adminService.getQuizzes(1, 100).subscribe({
      next: (res) => this.quizzes.set(res.items),
      error: () => {}
    });
  }

  loadFeedbacks(): void {
    this.isLoading.set(true);
    const parsedRating = this.selectedRating() ? Number(this.selectedRating()) : null;

    this.adminService.getFeedbacks(
      this.pageNumber(),
      this.pageSize(),
      this.searchTerm(),
      this.selectedQuizId() || undefined,
      parsedRating
    ).subscribe({
      next: (res) => {
        this.summary.set(res);
        this.items.set(res.feedbacks?.items ?? []);
        this.totalCount.set(res.feedbacks?.totalCount ?? 0);
        this.isLoading.set(false);
      },
      error: (err) => {
        this.isLoading.set(false);
        this.toastService.showError(err.error?.message || 'Unable to load candidate feedback.', 'Error');
      }
    });
  }

  applyFilters(): void {
    this.pageNumber.set(1);
    this.loadFeedbacks();
  }

  clearFilters(): void {
    this.searchTerm.set('');
    this.selectedQuizId.set('');
    this.selectedRating.set('');
    this.applyFilters();
  }

  onRatingChange(val: string): void {
    this.selectedRating.set(val);
    this.applyFilters();
  }

  onPageChange(page: number): void {
    this.pageNumber.set(page);
    this.loadFeedbacks();
  }

  onPageSizeChange(size: number): void {
    this.pageSize.set(size);
    this.pageNumber.set(1);
    this.loadFeedbacks();
  }

  getDifficultyBadgeClass(difficulty: string): string {
    switch (difficulty) {
      case 'Easy': return 'bg-success bg-opacity-10 text-success';
      case 'Balanced': return 'bg-primary bg-opacity-10 text-primary';
      case 'Challenging': return 'bg-warning bg-opacity-10 text-dark';
      case 'TooHard': return 'bg-danger bg-opacity-10 text-danger';
      default: return 'bg-light text-dark';
    }
  }
}
