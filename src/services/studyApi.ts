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
  WeakTopicRecord,
} from '../types.ts';
import { getAuthToken } from './firebase.ts';

async function postAuthedJson<T>(url: string, body: unknown): Promise<T> {
  const token = await getAuthToken();
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    try {
      const errData = (await response.json()) as { error?: string };
      if (errData?.error) message = errData.error;
    } catch {
      // keep fallback message
    }
    throw new Error(message);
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
}): Promise<{ citations: CitationRef[]; grounded: boolean }> {
  const token = await getAuthToken();
  const response = await fetch('/api/study/chat', {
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
  });

  if (!response.ok || !response.body) {
    let message = `Chat request failed (${response.status})`;
    try {
      const errData = (await response.json()) as { error?: string };
      if (errData?.error) message = errData.error;
    } catch {
      // ignore
    }
    throw new Error(message);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let citations: CitationRef[] = [];
  let grounded = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';

    for (const line of lines) {
      if (!line.startsWith('data: ')) continue;
      const payload = line.slice(6).trim();
      if (!payload) continue;
      const parsed = JSON.parse(payload) as {
        type: 'chunk' | 'done' | 'error';
        text?: string;
        citations?: CitationRef[];
        grounded?: boolean;
        error?: string;
      };
      if (parsed.type === 'error') {
        throw new Error(parsed.error || 'Chat streaming error');
      }
      if (parsed.type === 'chunk' && parsed.text) {
        params.onChunk(parsed.text);
      }
      if (parsed.type === 'done') {
        citations = parsed.citations ?? [];
        grounded = Boolean(parsed.grounded);
      }
    }
  }

  return { citations, grounded };
}
