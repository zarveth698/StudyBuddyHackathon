import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { createAuthMiddleware, type AuthenticatedRequest, type TokenVerifier } from './server/auth.ts';
import {
  analyzeStudyDocument,
  explainConceptSimply,
  generateAdaptiveQuizQuestions,
  generateDocumentSummaries,
  generatePersonalizedStudyPlan,
  generateStudyFlashcards,
  gradeQuizSubmission,
  streamGroundedChat,
  streamTutorAgentChat,
} from './server/gemini.ts';
import type { ExtractedPageInput } from './server/retrieval.ts';
import {
  formatUtcDateIso,
  isValidIsoDate,
  sanitizePreferredDays,
} from './server/studyPlanner.ts';
import { sanitizeDifficultyLevel } from './server/tutorAgent.ts';

export function formatApiError(error: unknown): { status: number; message: string } {
  const raw = error instanceof Error ? error.message : String(error ?? 'Unexpected server error');
  const lower = raw.toLowerCase();
  if (raw.includes('GEMINI_API_KEY') || raw.includes('API_KEY_INVALID') || raw.includes('403') || raw.includes('PERMISSION_DENIED')) {
    return {
      status: 503,
      message: 'Gemini AI key is missing or invalid on the server. Check Settings > Secrets.',
    };
  }
  if (raw.includes('429') || raw.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message: 'AI rate limit reached. Please wait a moment and try again.',
    };
  }
  if (
    raw.includes('503') ||
    raw.includes('UNAVAILABLE') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return {
      status: 503,
      message:
        'The AI model is temporarily experiencing high demand. Please wait a few seconds and click Try Again.',
    };
  }
  return { status: 500, message: raw };
}

export function createApp(options?: { tokenVerifier?: TokenVerifier }) {
  const app = express();
  app.use(express.json({ limit: '20mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, service: 'study-buddy' });
  });

  const authMiddleware = createAuthMiddleware(options?.tokenVerifier);

  function validatePagesPayload(pages: unknown): pages is ExtractedPageInput[] {
    return (
      Array.isArray(pages) &&
      pages.length > 0 &&
      pages.length <= 500 &&
      pages.every(
        (p) =>
          p &&
          typeof p === 'object' &&
          typeof (p as ExtractedPageInput).pageNumber === 'number' &&
          typeof (p as ExtractedPageInput).text === 'string'
      )
    );
  }

  app.post('/api/study/analyze', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { title, pages } = req.body ?? {};
      if (typeof title !== 'string' || !title.trim() || !validatePagesPayload(pages)) {
        res.status(400).json({ error: 'Valid document title and extracted pages are required.' });
        return;
      }
      const analysis = await analyzeStudyDocument(pages, title.trim());
      res.json(analysis);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/study/summaries', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { title, pages } = req.body ?? {};
      if (typeof title !== 'string' || !title.trim() || !validatePagesPayload(pages)) {
        res.status(400).json({ error: 'Valid document title and extracted pages are required.' });
        return;
      }
      const summaries = await generateDocumentSummaries(pages, title.trim());
      res.json(summaries);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/study/simplify', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { title, pages, concept } = req.body ?? {};
      if (
        typeof title !== 'string' ||
        !title.trim() ||
        typeof concept !== 'string' ||
        !concept.trim() ||
        !validatePagesPayload(pages)
      ) {
        res.status(400).json({ error: 'Document title, concept, and pages are required.' });
        return;
      }
      const result = await explainConceptSimply(pages, title.trim(), concept.trim().slice(0, 400));
      res.json(result);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/study/quiz/generate', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { title, pages, count, difficulty, questionTypes, weakTopics, recentScorePercent } =
        req.body ?? {};
      if (typeof title !== 'string' || !title.trim() || !validatePagesPayload(pages)) {
        res.status(400).json({ error: 'Valid document title and extracted pages are required.' });
        return;
      }
      const safeDiff = ['easy', 'medium', 'hard', 'adaptive'].includes(difficulty)
        ? difficulty
        : 'adaptive';
      const safeTypes = Array.isArray(questionTypes)
        ? [...new Set(questionTypes.filter((t) => ['mcq', 'true_false', 'short_answer'].includes(t)))]
        : (['mcq'] as const);

      if (safeTypes.length === 0) {
        res.status(400).json({ error: 'Select at least one valid question type.' });
        return;
      }

      const quiz = await generateAdaptiveQuizQuestions({
        pages,
        title: title.trim(),
        count: Number(count) || 5,
        difficulty: safeDiff,
        questionTypes: [...safeTypes],
        weakTopics: Array.isArray(weakTopics) ? weakTopics : [],
        recentScorePercent:
          typeof recentScorePercent === 'number' ? recentScorePercent : null,
      });
      res.json(quiz);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/study/quiz/grade', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { questions, answers, pages } = req.body ?? {};
      if (
        !Array.isArray(questions) ||
        questions.length === 0 ||
        !Array.isArray(answers) ||
        !validatePagesPayload(pages)
      ) {
        res.status(400).json({ error: 'Quiz questions, answers, and document pages are required.' });
        return;
      }
      const outcome = await gradeQuizSubmission({ questions, answers, pages });
      res.json(outcome);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/study/flashcards/generate', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { title, pages, count } = req.body ?? {};
      if (typeof title !== 'string' || !title.trim() || !validatePagesPayload(pages)) {
        res.status(400).json({ error: 'Valid document title and extracted pages are required.' });
        return;
      }
      const flashcards = await generateStudyFlashcards(pages, title.trim(), Number(count) || 12);
      res.json({ flashcards });
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/study/chat', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { title, pages, question, history } = req.body ?? {};
      if (
        typeof title !== 'string' ||
        !title.trim() ||
        typeof question !== 'string' ||
        !question.trim() ||
        !validatePagesPayload(pages)
      ) {
        res.status(400).json({ error: 'Document title, question, and extracted pages are required.' });
        return;
      }

      await streamGroundedChat(
        {
          pages,
          title: title.trim(),
          question: question.trim().slice(0, 2000),
          history: Array.isArray(history) ? history : [],
        },
        res
      );
    } catch (error) {
      const formatted = formatApiError(error);
      if (!res.headersSent) {
        res.status(formatted.status).json({ error: formatted.message });
      } else {
        res.write(`data: ${JSON.stringify({ type: 'error', error: formatted.message })}\n\n`);
        res.end();
      }
    }
  });

  app.post('/api/study/planner/generate', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const body = req.body ?? {};
      const examDate = typeof body.examDate === 'string' ? body.examDate.trim() : '';
      const todayIso =
        typeof body.todayIso === 'string' && isValidIsoDate(body.todayIso.trim())
          ? body.todayIso.trim()
          : formatUtcDateIso(new Date());
      const dailyStudyMinutes = Number(body.dailyStudyMinutes);
      const preferredDays = sanitizePreferredDays(body.preferredDays);
      const subjects = Array.isArray(body.subjects)
        ? body.subjects
            .map((s: unknown) => String(s || '').trim().slice(0, 120))
            .filter(Boolean)
            .slice(0, 20)
        : [];
      const documents = Array.isArray(body.documents) ? body.documents.slice(0, 12) : [];

      if (!isValidIsoDate(examDate)) {
        res.status(400).json({ error: 'A valid exam or target completion date (YYYY-MM-DD) is required.' });
        return;
      }
      if (!Number.isFinite(dailyStudyMinutes) || dailyStudyMinutes < 15 || dailyStudyMinutes > 720) {
        res.status(400).json({ error: 'Daily available study time must be between 15 and 720 minutes.' });
        return;
      }
      if (subjects.length === 0 && documents.length === 0) {
        res.status(400).json({
          error: 'Enter at least one subject or topic (or upload a study PDF) to generate a plan.',
        });
        return;
      }

      const plan = await generatePersonalizedStudyPlan({
        examDate,
        subjects,
        dailyStudyMinutes: Math.round(dailyStudyMinutes),
        preferredDays,
        studyGoals: typeof body.studyGoals === 'string' ? body.studyGoals.trim().slice(0, 1000) : '',
        todayIso,
        mode: body.mode === 'adapt' ? 'adapt' : 'generate',
        reason: typeof body.reason === 'string' ? body.reason.trim().slice(0, 400) : '',
        weakTopics: Array.isArray(body.weakTopics) ? body.weakTopics.slice(0, 25) : [],
        masteredTopics: Array.isArray(body.masteredTopics) ? body.masteredTopics.slice(0, 25) : [],
        recentQuizzes: Array.isArray(body.recentQuizzes) ? body.recentQuizzes.slice(0, 12) : [],
        documents,
        completedTasks: Array.isArray(body.completedTasks) ? body.completedTasks.slice(0, 30) : [],
        missedTasks: Array.isArray(body.missedTasks) ? body.missedTasks.slice(0, 20) : [],
      });

      res.json(plan);
    } catch (error) {
      const formatted = formatApiError(error);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  app.post('/api/tutor/chat', authMiddleware, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { message, history, difficultyLevel, subjectFocus, images } = req.body ?? {};
      const hasImages = Array.isArray(images) && images.length > 0;
      const textMessage = typeof message === 'string' ? message.trim() : '';

      if (!textMessage && !hasImages) {
        res.status(400).json({ error: 'A message or at least one image is required to chat with Study Buddy AI.' });
        return;
      }

      const safeImages = Array.isArray(images)
        ? images
            .filter(
              (img: any) =>
                img &&
                typeof img.mimeType === 'string' &&
                img.mimeType.startsWith('image/') &&
                typeof img.dataBase64 === 'string' &&
                img.dataBase64.length > 0
            )
            .slice(0, 4)
            .map((img: any) => ({
              name: typeof img.name === 'string' ? img.name.slice(0, 120) : 'image',
              mimeType: String(img.mimeType).slice(0, 50),
              dataBase64: String(img.dataBase64).slice(0, 1500000),
            }))
        : [];

      await streamTutorAgentChat(
        {
          message: textMessage.slice(0, 6000),
          history: Array.isArray(history) ? history : [],
          difficultyLevel: sanitizeDifficultyLevel(difficultyLevel),
          subjectFocus:
            typeof subjectFocus === 'string' && subjectFocus.trim()
              ? subjectFocus.trim().slice(0, 80)
              : 'General',
          images: safeImages,
        },
        res
      );
    } catch (error) {
      const formatted = formatApiError(error);
      if (!res.headersSent) {
        res.status(formatted.status).json({ error: formatted.message });
      } else {
        res.write(`data: ${JSON.stringify({ type: 'error', error: formatted.message })}\n\n`);
        res.end();
      }
    }
  });

  return app;
}

async function startServer() {
  const app = createApp();
  const port = Number(process.env.PORT) || 3000;
  const isProduction = process.env.NODE_ENV === 'production';

  if (isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(port, '0.0.0.0', () => {
    console.log(`Study Buddy server listening on http://0.0.0.0:${port} (${isProduction ? 'production' : 'development'})`);
  });
}

if (process.env.NODE_ENV !== 'test') {
  startServer().catch((err) => {
    console.error('Failed to start Study Buddy server:', err);
    process.exit(1);
  });
}
