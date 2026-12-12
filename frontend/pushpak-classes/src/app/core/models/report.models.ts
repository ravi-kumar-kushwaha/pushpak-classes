import { PagedResult } from './api.models';

export interface UserAttemptHistoryDto {
  id: string;
  quizId: string;
  quizTitle: string;
  categoryName: string;
  startedAtUtc: string;
  submittedAtUtc?: string;
  status: string;
  score?: number | null;
  totalMarks: number;
  percent?: number | null;
  passed?: boolean | null;
  tabSwitchCount: number;
}

export interface UserDashboardDto {
  totalAttempts: number;
  averageScore: number;
  bestScore: number;
  passRate: number;
  totalQuizzesAttempted: number;
  recentAttempts: UserAttemptHistoryDto[];
}

export interface OptionReviewDto {
  optionId: string;
  text: string;
  textEn?: string;
  textHi?: string;
  isCorrect: boolean;
  isSelected?: boolean;
  isSelectedByStudent?: boolean;
}

export interface QuestionReviewDto {
  questionId: string;
  text: string;
  textEn?: string;
  textHi?: string;
  type: string;
  marks: number;
  marksAwarded: number;
  isCorrect: boolean;
  options: OptionReviewDto[];
}

export interface AttemptReviewDto {
  attemptId: string;
  quizId: string;
  quizTitle: string;
  userId?: string;
  userFullName?: string;
  userEmail?: string;
  status: string;
  score?: number | null;
  totalMarks: number;
  percent?: number | null;
  passed?: boolean | null;
  startedAtUtc: string;
  submittedAtUtc?: string;
  tabSwitchCount: number;
  isScoringPending?: boolean;
  feedback?: AttemptFeedbackDto | null;
  questions: QuestionReviewDto[];
}

export type FeedbackDifficulty = 'Easy' | 'Balanced' | 'Challenging' | 'TooHard';

export interface SubmitAttemptFeedbackRequestDto {
  rating: number;
  difficulty?: FeedbackDifficulty | string | null;
  comment?: string | null;
}

export interface AttemptFeedbackDto {
  id: string;
  attemptId: string;
  quizId: string;
  quizTitle: string;
  userId: string;
  userFullName: string;
  userEmail: string;
  rating: number;
  difficulty?: string | null;
  comment?: string | null;
  createdAtUtc: string;
}

export interface AdminFeedbackSummaryDto {
  feedbacks: PagedResult<AttemptFeedbackDto>;
  averageRating: number;
  totalResponses: number;
  fiveStarCount: number;
}
