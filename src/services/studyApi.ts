import type {
  ChapterSummary,
  CitationRef,
  DocumentChapter,
  ExtractedPage,
  ImportantTopicItem,
  KeyConcept,
  QuestionGradingResult,
  QuestionType,
  QuizAnswerEntry,
  QuizDifficulty,
  QuizQuestion,
  StudyPlanTask,
  TutorDifficultyLevel,
  WeakTopicRecord,
  Weekday,
} from '../types.ts';
import { sanitizeUserFacingError } from './authValidation.ts';
import { getAuthToken } from './firebase.ts';

async function postAuthedJson<T>(url: string, body: unknown, timeoutMs = 55000): Promise<T> {
  const token = await getAuthToken();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('The request took too long. Please try again.');
    }
    throw new Error('Network error. Please check your connection and try again.');
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const errData = (await response.json()) as { error?: string };
      if (errData?.error) message = errData.error;
    } catch {
      // keep fallback message
    }
    throw new Error(sanitizeUserFacingError(message, 'Request failed. Please try again.'));
  }

  return (await response.json()) as T;
}

export async function requestDocumentAnalysis(title: string, pages: ExtractedPage[]) {
  return postAuthedJson<{
    chapters: DocumentChapter[];
    keyConcepts: KeyConcept[];
    importantTopics: ImportantTopicItem[];
  }>('/api/study/analyze', { title, pages });
}

export async function requestDocumentSummaries(title: string, pages: ExtractedPage[]) {
  return postAuthedJson<{
    shortSummary: string;
    detailedSummary: string;
    chapterSummaries: ChapterSummary[];
  }>('/api/study/summaries', { title, pages });
}

export async function requestConceptSimplification(
  title: string,
  pages: ExtractedPage[],
  concept: string
) {
  return postAuthedJson<{
    simpleExplanation: string;
    analogy: string;
    keyTakeaways: string[];
    citations: CitationRef[];
    grounded: boolean;
  }>('/api/study/simplify', { title, pages, concept });
}

export async function requestAdaptiveQuiz(params: {
  title: string;
  pages: ExtractedPage[];
  count: number;
  difficulty: QuizDifficulty;
  questionTypes: QuestionType[];
  weakTopics: WeakTopicRecord[];
  recentScorePercent?: number | null;
}) {
  return postAuthedJson<{
    effectiveDifficulty: 'easy' | 'medium' | 'hard';
    targetedWeakTopics: string[];
    questions: QuizQuestion[];
  }>('/api/study/quiz/generate', params);
}

export async function requestQuizGrading(params: {
  questions: QuizQuestion[];
  answers: QuizAnswerEntry[];
  pages: ExtractedPage[];
}) {
  return postAuthedJson<{
    gradingResults: QuestionGradingResult[];
    status: 'pending_retry' | 'completed';
    totalEarned: number;
    totalPossible: number;
    scorePercent: number;
    weakTopicsDetected: string[];
  }>('/api/study/quiz/grade', params);
}

export async function requestFlashcardsGeneration(
  title: string,
  pages: ExtractedPage[],
  count = 12
) {
  return postAuthedJson<{
    flashcards: Array<{ front: string; back: string; topic: string; pageRef: number }>;
  }>('/api/study/flashcards/generate', { title, pages, count });
}

export async function streamPdfChat(params: {
  title: string;
  pages: ExtractedPage[];
  question: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  onChunk: (chunk: string) => void;
  signal?: AbortSignal;
}): Promise<{ citations: CitationRef[]; grounded: boolean; aborted?: boolean }> {
  const token = await getAuthToken();
  let response: Response;
  try {
    response = await fetch('/api/study/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        title: params.title,
        pages: params.pages,
        question: params.question,
        history: params.history,
      }),
      signal: params.signal,
    });
  } catch (fetchErr) {
    if (params.signal?.aborted) {
      return { citations: [], grounded: false, aborted: true };
    }
    throw fetchErr;
  }

  if (!response.ok || !response.body) {
    let message = `Chat request failed (${response.status})`;
    try {
      const errData = (await response.json()) as { error?: string };
    if (errData?.error) message = errData.error;
    } catch {
      // ignore
    }
    throw new Error(sanitizeUserFacingError(message, 'Chat request failed. Please try again.'));
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let citations: CitationRef[] = [];
  let grounded = false;

  const processLine = (line: string) => {
    if (!line.startsWith('data: ')) return;
    const payload = line.slice(6).trim();
    if (!payload) return;
    let parsed: {
      type: 'chunk' | 'done' | 'error';
      text?: string;
      citations?: CitationRef[];
      grounded?: boolean;
      error?: string;
    };
    try {
      parsed = JSON.parse(payload);
    } catch {
      return;
    }
    if (parsed.type === 'error') {
      throw new Error(
        sanitizeUserFacingError(parsed.error, 'Unable to answer right now. Please try again.')
      );
    }
    if (parsed.type === 'chunk' && parsed.text) {
      params.onChunk(parsed.text);
    }
    if (parsed.type === 'done') {
      citations = parsed.citations ?? [];
      grounded = Boolean(parsed.grounded);
    }
  };

  try {
    while (true) {
      if (params.signal?.aborted) {
        try {
          await reader.cancel();
        } catch {
          // ignore
        }
        return { citations, grounded, aborted: true };
      }

      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        processLine(line);
      }
    }

    if (buffer.trim()) {
      processLine(buffer.trim());
    }
  } catch (streamErr) {
    if (params.signal?.aborted) {
      return { citations, grounded, aborted: true };
    }
    throw streamErr;
  }

  return { citations, grounded, aborted: false };
}

export async function requestPersonalizedStudyPlan(params: {
  examDate: string;
  subjects: string[];
  dailyStudyMinutes: number;
  preferredDays: Weekday[];
  studyGoals: string;
  todayIso: string;
  mode: 'generate' | 'adapt';
  reason: string;
  weakTopics: WeakTopicRecord[];
  masteredTopics: WeakTopicRecord[];
  recentQuizzes: Array<{
    documentTitle: string;
    effectiveDifficulty: string;
    scorePercent: number;
    weakTopicsDetected: string[];
    status: string;
  }>;
  documents: Array<{
    id: string;
    title: string;
    chapters: Array<{ title: string; startPage: number; endPage: number }>;
    importantTopics: Array<{ title: string; chapter: string; examPriority: 'high' | 'medium' }>;
  }>;
  completedTasks: StudyPlanTask[];
  missedTasks: StudyPlanTask[];
}) {
  return postAuthedJson<{
    title: string;
    adaptiveSummary: string;
    aiRecommendations: string[];
    tasks: StudyPlanTask[];
  }>('/api/study/planner/generate', params);
}

export async function streamTutorAgentChat(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  difficultyLevel: TutorDifficultyLevel;
  subjectFocus: string;
  images?: Array<{ name?: string; mimeType: string; dataBase64: string }>;
  onChunk: (chunk: string) => void;
  signal?: AbortSignal;
}): Promise<{ fullText: string; aborted?: boolean }> {
  const token = await getAuthToken();
  let response: Response;
  try {
    response = await fetch('/api/tutor/chat', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        message: params.message,
        history: params.history,
        difficultyLevel: params.difficultyLevel,
        subjectFocus: params.subjectFocus,
        images: params.images ?? [],
      }),
      signal: params.signal,
    });
  } catch (fetchErr) {
    if (params.signal?.aborted) {
      return { fullText: '', aborted: true };
    }
    throw fetchErr;
  }

  if (!response.ok || !response.body) {
    let message = `Tutor request failed (${response.status})`;
    try {
      const errData = (await response.json()) as { error?: string };
      if (errData?.error) message = errData.error;
    } catch {
      // ignore parse fallback
    }
    throw new Error(sanitizeUserFacingError(message, 'Tutor request failed. Please try again.'));
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let fullText = '';

  const processTutorLine = (line: string) => {
    if (!line.startsWith('data: ')) return;
    const payload = line.slice(6).trim();
    if (!payload) return;
    let parsed: {
      type: 'chunk' | 'done' | 'error';
      text?: string;
      fullText?: string;
      error?: string;
    };
    try {
      parsed = JSON.parse(payload);
    } catch {
      return;
    }
    if (parsed.type === 'error') {
      throw new Error(
        sanitizeUserFacingError(parsed.error, 'Tutor response failed. Please try again.')
      );
    }
    if (parsed.type === 'chunk' && parsed.text) {
      fullText += parsed.text;
      params.onChunk(parsed.text);
    }
    if (parsed.type === 'done' && parsed.fullText) {
      fullText = parsed.fullText;
    }
  };

  try {
    while (true) {
      if (params.signal?.aborted) {
        try {
          await reader.cancel();
        } catch {
          // ignore
        }
        return { fullText, aborted: true };
      }

      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        processTutorLine(line);
      }
    }

    if (buffer.trim()) {
      processTutorLine(buffer.trim());
    }
  } catch (streamErr) {
    if (params.signal?.aborted) {
      return { fullText, aborted: true };
    }
    throw streamErr;
  }

  return { fullText, aborted: false };
}


