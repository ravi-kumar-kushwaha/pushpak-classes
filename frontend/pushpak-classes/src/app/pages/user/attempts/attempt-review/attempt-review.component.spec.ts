import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { AttemptReviewComponent } from './attempt-review.component';
import { AttemptService } from '../../../../core/services/attempt.service';
import { ToastService } from '../../../../core/services/toast.service';
import { AttemptFeedbackDto, AttemptReviewDto } from '../../../../core/models/report.models';

describe('AttemptReviewComponent', () => {
  let component: AttemptReviewComponent;
  let fixture: ComponentFixture<AttemptReviewComponent>;
  let attemptServiceSpy: {
    getReview: ReturnType<typeof vi.fn>;
    submitFeedback: ReturnType<typeof vi.fn>;
    downloadCertificate: ReturnType<typeof vi.fn>;
  };
  let toastServiceSpy: {
    showSuccess: ReturnType<typeof vi.fn>;
    showError: ReturnType<typeof vi.fn>;
  };

  const baseReview: AttemptReviewDto = {
    attemptId: 'att-1',
    quizId: 'quiz-1',
    quizTitle: 'Electrostatics Mock Test',
    userId: 'user-1',
    userFullName: 'Aarav Sharma',
    userEmail: 'aarav@example.com',
    status: 'Submitted',
    startedAtUtc: new Date().toISOString(),
    submittedAtUtc: new Date().toISOString(),
    score: 8,
    totalMarks: 10,
    percent: 80,
    passed: true,
    tabSwitchCount: 0,
    isScoringPending: false,
    feedback: null,
    questions: []
  };

  beforeEach(async () => {
    attemptServiceSpy = {
      getReview: vi.fn().mockReturnValue(of(baseReview)),
      submitFeedback: vi.fn(),
      downloadCertificate: vi.fn()
    };
    toastServiceSpy = {
      showSuccess: vi.fn(),
      showError: vi.fn()
    };

    await TestBed.configureTestingModule({
      imports: [AttemptReviewComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { params: { id: 'att-1' } } } },
        { provide: AttemptService, useValue: attemptServiceSpy },
        { provide: ToastService, useValue: toastServiceSpy }
      ]
    }).compileComponents();

    fixture = TestBed.createComponent(AttemptReviewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should render the feedback form when feedback has not been submitted yet', () => {
    const el: HTMLElement = fixture.nativeElement;
    expect(el.textContent).toContain('How was your experience with this test?');
    const submitBtn = Array.from(el.querySelectorAll('button')).find(b => b.textContent?.includes('Submit Feedback'));
    expect(submitBtn?.hasAttribute('disabled')).toBe(true);
  });

  it('should submit rating, difficulty, and comment and transition to submitted state', () => {
    const savedFeedback: AttemptFeedbackDto = {
      id: 'fb-1',
      attemptId: 'att-1',
      quizId: 'quiz-1',
      quizTitle: 'Electrostatics Mock Test',
      userId: 'user-1',
      userFullName: 'Aarav Sharma',
      userEmail: 'aarav@example.com',
      rating: 5,
      difficulty: 'Balanced',
      comment: 'Great questions!',
      createdAtUtc: new Date().toISOString()
    };
    attemptServiceSpy.submitFeedback.mockReturnValue(of(savedFeedback));

    component.selectedRating.set(5);
    component.toggleDifficulty('Balanced');
    component.feedbackComment.set('  Great questions!  ');
    fixture.detectChanges();

    component.submitFeedback();
    fixture.detectChanges();

    expect(attemptServiceSpy.submitFeedback).toHaveBeenCalledWith('att-1', {
      rating: 5,
      difficulty: 'Balanced',
      comment: 'Great questions!'
    });
    expect(toastServiceSpy.showSuccess).toHaveBeenCalled();
    expect(fixture.nativeElement.textContent).toContain('Thank you for sharing your test experience!');
    expect(fixture.nativeElement.textContent).toContain('5/5');
  });

  it('should immediately show confirmation card when review already contains feedback', () => {
    attemptServiceSpy.getReview.mockReturnValue(of({
      ...baseReview,
      feedback: {
        id: 'fb-existing',
        attemptId: 'att-1',
        quizId: 'quiz-1',
        quizTitle: 'Electrostatics Mock Test',
        userId: 'user-1',
        userFullName: 'Aarav Sharma',
        userEmail: 'aarav@example.com',
        rating: 4,
        difficulty: 'TooHard',
        comment: 'Physics numericals were tough.',
        createdAtUtc: new Date().toISOString()
      }
    }));

    component.loadReview(false);
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent || '';
    expect(text).toContain('Feedback Submitted');
    expect(text).toContain('Too Hard');
    expect(text).toContain('Physics numericals were tough.');
  });
});
