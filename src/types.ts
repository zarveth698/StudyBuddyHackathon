export type ProcessingStatus =
  | 'validating'
  | 'extracting'
  | 'uploading'
  | 'indexing'
  | 'analyzing'
  | 'ready'
  | 'failed';

export interface DocumentChapter {
  title: string;
  startPage: number;
  endPage: number;
  summary: string;
}

export interface KeyConcept {
  term: string;
  definition: string;
  pageRef: number;
  importance: 'high' | 'medium';
}

export interface ChapterSummary {
  chapterTitle: string;
  startPage: number;
  endPage: number;
  summary: string;
  keyTakeaways: string[];
}

export interface ImportantTopicItem {
  id: string;
  category: 'topic' | 'definition' | 'formula' | 'key_point';
  title: string;
  content: string;
  chapter: string;
  pageRef: number;
  examPriority: 'high' | 'medium';
}

export interface ExtractedPage {
  pageNumber: number;
  text: string;
  headings: string[];
}

export interface PageChunk {
  id?: string;
  userId: string;
  documentId: string;
  chunkIndex: number;
  startPage: number;
  endPage: number;
  pages: ExtractedPage[];
  createdAt?: unknown;
}

export interface StudyDocument {
  id: string;
  userId: string;
  title: string;
  fileName: string;
  fileSizeBytes: number;
  pageCount: number;
  chunkCount: number;
  storagePath: string;
  processingStatus: ProcessingStatus;
  errorMessage: string;
  chapters: DocumentChapter[];
  keyConcepts: KeyConcept[];
  shortSummary: string;
  detailedSummary: string;
  chapterSummaries: ChapterSummary[];
  importantTopics: ImportantTopicItem[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface WeakTopicRecord {
  topic: string;
  documentId: string;
  documentTitle: string;
  attempts: number;
  correctCount: number;
  accuracy: number;
  lastPracticedAt: string;
}

export interface UserProfile {
  uid: string;
  fullName: string;
  displayName: string;
  email: string;
  photoURL: string;
  weakTopics: WeakTopicRecord[];
  totalQuizzesCompleted: number;
  averageScore: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type QuestionType = 'mcq' | 'true_false' | 'short_answer';
export type QuizDifficulty = 'easy' | 'medium' | 'hard' | 'adaptive';
export type EffectiveDifficulty = 'easy' | 'medium' | 'hard';

export interface RubricCriterion {
  criterion: string;
  weight: number;
}

export interface QuizQuestion {
  id: string;
  type: QuestionType;
  prompt: string;
  options: string[];
  correctAnswer: string;
  referenceAnswer: string;
  scoringRubric: RubricCriterion[];
  explanation: string;
  topic: string;
  pageRef: number;
}

export interface QuizAnswerEntry {
  questionId: string;
  answer: string;
}

export interface QuestionGradingResult {
  questionId: string;
  earned: number;
  maxPoints: number;
  verdict: 'correct' | 'partial' | 'incorrect';
  matchedCriteria: string[];
  missingCriteria: string[];
  feedback: string;
  gradingStatus: 'graded' | 'pending_retry';
  errorMessage?: string;
}

export interface StudyQuiz {
  id: string;
  userId: string;
  documentId: string;
  documentTitle: string;
  difficulty: QuizDifficulty;
  effectiveDifficulty: EffectiveDifficulty;
  targetedWeakTopics: string[];
  status: 'in_progress' | 'grading' | 'pending_retry' | 'completed';
  questions: QuizQuestion[];
  answers: QuizAnswerEntry[];
  gradingResults: QuestionGradingResult[];
  scorePercent: number;
  totalEarned: number;
  totalPossible: number;
  weakTopicsDetected: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FlashcardItem {
  id: string;
  userId: string;
  documentId: string;
  front: string;
  back: string;
  topic: string;
  pageRef: number;
  masteryStatus: 'unseen' | 'learning' | 'mastered';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CitationRef {
  page: number;
  excerpt: string;
}

export interface ChatMessageItem {
  id: string;
  userId: string;
  documentId: string;
  role: 'user' | 'assistant';
  content: string;
  citations: CitationRef[];
  grounded: boolean;
  createdAt?: unknown;
}

export type StudyStudioTab =
  | 'overview'
  | 'summaries'
  | 'topics'
  | 'quiz'
  | 'flashcards'
  | 'chat';

export type Weekday = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export type PlannerActivityType =
  | 'study'
  | 'revision'
  | 'practice_quiz'
  | 'flashcards'
  | 'mock_review';

export type PlannerPriority = 'high' | 'medium' | 'low';

export interface StudyPlanTask {
  id: string;
  date: string; // YYYY-MM-DD
  dayOfWeek: Weekday;
  topic: string;
  subject: string;
  activityType: PlannerActivityType;
  durationMinutes: number;
  priority: PlannerPriority;
  completed: boolean;
  completedAt: string;
  documentId: string;
  chapterRef: string;
  notes: string;
}

export interface StudyPlannerPreferences {
  examDate: string;
  subjects: string[];
  dailyStudyMinutes: number;
  preferredDays: Weekday[];
  studyGoals: string;
}

export interface StudyPlan {
  id: string;
  userId: string;
  title: string;
  examDate: string;
  subjects: string[];
  dailyStudyMinutes: number;
  preferredDays: Weekday[];
  studyGoals: string;
  status: 'active' | 'archived';
  aiRecommendations: string[];
  adaptiveSummary: string;
  masteredTopicsSnapshot: string[];
  weakTopicsSnapshot: string[];
  tasks: StudyPlanTask[];
  lastQuizCount: number;
  lastQuizSignature: string;
  lastAdaptedAt: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type TutorDifficultyLevel = 'auto' | 'beginner' | 'intermediate' | 'advanced';

export interface AiConversation {
  id: string;
  userId: string;
  title: string;
  difficultyLevel: TutorDifficultyLevel;
  subjectFocus: string;
  messageCount: number;
  lastMessagePreview: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttachedImageItem {
  name: string;
  mimeType: string;
  dataBase64: string;
}

export interface AttachedImageDraft extends AttachedImageItem {
  id: string;
  previewUrl: string;
  sizeBytes: number;
}

export interface AiChatMessage {
  id: string;
  userId: string;
  conversationId: string;
  role: 'user' | 'assistant';
  content: string;
  difficultyLevel: TutorDifficultyLevel;
  images?: AttachedImageItem[];
  createdAt?: unknown;
}



