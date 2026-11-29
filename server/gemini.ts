import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { Response } from 'express';
import {
  buildQuizGenerationPromptConfig,
  computeAdaptivePlan,
  filterAndNormalizeGeneratedQuestions,
  gradeObjectiveQuestion,
  normalizeSemanticScore,
  summarizeQuizOutcome,
  type QuestionGradeOutcome,
  type QuizQuestionInput,
  type QuizQuestionType,
  type WeakTopicInput,
} from './adaptiveQuiz.ts';
import {
  buildPageContext,
  chunkPagesForMapReduce,
  extractCitationsFromAnswer,
  isRefusalResponse,
  normalizePages,
  validateCitations,
  type ExtractedPageInput,
} from './retrieval.ts';
import {
  buildStudyPlannerPromptConfig,
  computeTargetStudyDates,
  normalizeGeneratedStudyPlan,
  type PlannerGenerationInput,
} from './studyPlanner.ts';
import {
  buildTutorAgentPromptConfig,
  type TutorDifficultyLevel,
  type TutorHistoryTurn,
  type TutorPromptImage,
} from './tutorAgent.ts';

export const PRIMARY_MODEL_ID = 'gemini-4-hydrogen';
export const FALLBACK_MODEL_ID = 'gemini-3.1-flash-lite';
const DEFAULT_MODELS = [PRIMARY_MODEL_ID, FALLBACK_MODEL_ID] as const;

export const FAST_MODEL_ID = 'gemini-3.1-flash-lite';
export const FAST_MODELS = [FAST_MODEL_ID, PRIMARY_MODEL_ID] as const;

export const TUTOR_FAST_MODEL_ID = 'gemini-3.1-flash-lite';
export const TUTOR_FALLBACK_MODEL_ID = 'gemini-4-hydrogen';
export const TUTOR_MODELS = [TUTOR_FAST_MODEL_ID, TUTOR_FALLBACK_MODEL_ID] as const;

const FAST_RETRY_OPTIONS = {
  models: FAST_MODELS,
  maxRetriesPerModel: 1,
  baseDelayMs: 400,
} as const;

export function getThinkingLevelForModel(model: string): ThinkingLevel {
  return model === FAST_MODEL_ID ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
}


function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured on the server. Add your Gemini API key in Settings > Secrets.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function extractErrorText(error: unknown): string {
  if (error instanceof Error) {
    const status = (error as { status?: unknown }).status;
    return `${status ? `${status} ` : ''}${error.message}`;
  }
  if (typeof error === 'string') return error;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

export function isTransientAiError(error: unknown): boolean {
  const msg = extractErrorText(error).toLowerCase();
  return (
    msg.includes('503') ||
    msg.includes('429') ||
    msg.includes('502') ||
    msg.includes('504') ||
    msg.includes('unavailable') ||
    msg.includes('resource_exhausted') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('try again later') ||
    msg.includes('fetch failed') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('und_err_')
  );
}

export function parseJsonResponse<T = Record<string, unknown>>(rawText: string | undefined): T {
  const cleaned = (rawText ?? '{}')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  try {
    return JSON.parse(cleaned || '{}') as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace !== -1 && lastBrace > firstBrace) {
      return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
    }
    throw new Error('AI returned an unexpected format. Please try again.');
  }
}

export async function withModelRetryAndFallback<T>(
  fn: (model: string) => Promise<T>,
  options?: {
    models?: readonly string[];
    maxRetriesPerModel?: number;
    baseDelayMs?: number;
    canRetry?: () => boolean;
  }
): Promise<T> {
  const models = options?.models ?? DEFAULT_MODELS;
  const maxRetriesPerModel = options?.maxRetriesPerModel ?? 2;
  const baseDelayMs = options?.baseDelayMs ?? 900;
  let lastError: unknown;

  for (let mIdx = 0; mIdx < models.length; mIdx++) {
    const model = models[mIdx];
    const hasNextModel = mIdx < models.length - 1;

    for (let attempt = 0; attempt <= maxRetriesPerModel; attempt++) {
      try {
        return await fn(model);
      } catch (error) {
        lastError = error;
        if (options?.canRetry && !options.canRetry()) {
          throw error;
        }
        const msg = extractErrorText(error).toLowerCase();
        const isTransient = isTransientAiError(error);
        const isModelNotFound = msg.includes('404') || msg.includes('not_found');

        if (!isTransient && !(isModelNotFound && hasNextModel)) {
          throw error;
        }

        if (isModelNotFound && hasNextModel) {
          break;
        }

        if (attempt < maxRetriesPerModel) {
          const jitter = Math.floor(Math.random() * Math.min(300, baseDelayMs));
          const delay = baseDelayMs * Math.pow(2, attempt) + jitter;
          await new Promise((resolve) => setTimeout(resolve, delay));
        }
      }
    }
  }

  throw lastError;
}

function clampPageRef(page: number, totalPages: number): number {
  const n = Math.round(Number(page) || 1);
  return Math.max(1, Math.min(Math.max(1, totalPages), n));
}

export async function analyzeStudyDocument(pagesInput: ExtractedPageInput[], title: string) {
  const ai = getAiClient();
  const pages = normalizePages(pagesInput);
  const totalPages = pages.length;
  const chunks = chunkPagesForMapReduce(pages, 44000);

  if (chunks.length === 0) {
    throw new Error('No readable text pages were provided for document analysis.');
  }

  // Analyze chunk(s) in parallel and merge chapters, key concepts, and important topics
  const partialAnalyses = await Promise.all(
    chunks.slice(0, 4).map(async (chunkPages) => {
      const startP = chunkPages[0].pageNumber;
      const endP = chunkPages[chunkPages.length - 1].pageNumber;
      const context = chunkPages
        .map((p) => `[Page ${p.pageNumber}]\n${p.text}`)
        .join('\n\n');

      return withModelRetryAndFallback(async (model) => {
        const response = await ai.models.generateContent({
          model,
          contents: `Analyze pages ${startP}-${endP} of "${title}". Return concise chapters, key concepts, and high-yield exam topics.\n\n${context}`,
          config: {
            systemInstruction:
              'You are a fast academic study analyst. Extract concise structured chapters/sections, high-value key concepts, and exam-ready important topics (definitions, formulas, key points) grounded strictly in the provided pages with accurate page numbers.',
            thinkingConfig: { thinkingLevel: getThinkingLevelForModel(model) },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                chapters: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      title: { type: Type.STRING },
                      startPage: { type: Type.INTEGER },
                      endPage: { type: Type.INTEGER },
                      summary: { type: Type.STRING },
                    },
                    required: ['title', 'startPage', 'endPage', 'summary'],
                  },
                },
                keyConcepts: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      term: { type: Type.STRING },
                      definition: { type: Type.STRING },
                      pageRef: { type: Type.INTEGER },
                      importance: { type: Type.STRING },
                    },
                    required: ['term', 'definition', 'pageRef', 'importance'],
                  },
                },
                importantTopics: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      category: { type: Type.STRING },
                      title: { type: Type.STRING },
                      content: { type: Type.STRING },
                      chapter: { type: Type.STRING },
                      pageRef: { type: Type.INTEGER },
                      examPriority: { type: Type.STRING },
                    },
                    required: ['category', 'title', 'content', 'chapter', 'pageRef', 'examPriority'],
                  },
                },
              },
              required: ['chapters', 'keyConcepts', 'importantTopics'],
            },
          },
        });

        return parseJsonResponse<any>(response.text);
      }, FAST_RETRY_OPTIONS);
    })
  );

  const chapters = partialAnalyses
    .flatMap((a) => (Array.isArray(a.chapters) ? a.chapters : []))
    .slice(0, 60)
    .map((c) => ({
      title: String(c.title || 'Section').slice(0, 140),
      startPage: clampPageRef(c.startPage, totalPages),
      endPage: clampPageRef(Math.max(c.startPage || 1, c.endPage || 1), totalPages),
      summary: String(c.summary || '').slice(0, 500),
    }));

  const keyConcepts = partialAnalyses
    .flatMap((a) => (Array.isArray(a.keyConcepts) ? a.keyConcepts : []))
    .slice(0, 80)
    .map((k) => ({
      term: String(k.term || 'Concept').slice(0, 120),
      definition: String(k.definition || '').slice(0, 600),
      pageRef: clampPageRef(k.pageRef, totalPages),
      importance: k.importance === 'high' ? ('high' as const) : ('medium' as const),
    }));

  const rawTopics = partialAnalyses
    .flatMap((a) => (Array.isArray(a.importantTopics) ? a.importantTopics : []))
    .slice(0, 100);

  const importantTopics = rawTopics.map((t, index) => {
    const validCat = ['topic', 'definition', 'formula', 'key_point'].includes(t.category)
      ? (t.category as 'topic' | 'definition' | 'formula' | 'key_point')
      : 'topic';
    return {
      id: `topic_${index + 1}`,
      category: validCat,
      title: String(t.title || 'Important Topic').slice(0, 140),
      content: String(t.content || '').slice(0, 900),
      chapter: String(t.chapter || 'General').slice(0, 120),
      pageRef: clampPageRef(t.pageRef, totalPages),
      examPriority: t.examPriority === 'high' ? ('high' as const) : ('medium' as const),
    };
  });

  return { chapters, keyConcepts, importantTopics };
}

export async function generateDocumentSummaries(pagesInput: ExtractedPageInput[], title: string) {
  const ai = getAiClient();
  const pages = normalizePages(pagesInput);
  const totalPages = pages.length;
  const chunks = chunkPagesForMapReduce(pages, 44000);

  if (chunks.length === 0) {
    throw new Error('No pages available to summarize.');
  }

  // Generate chunk summaries first for large documents, then synthesize
  const chunkResults = await Promise.all(
    chunks.slice(0, 4).map(async (chunkPages) => {
      const context = chunkPages
        .map((p) => `[Page ${p.pageNumber}]\n${p.text}`)
        .join('\n\n');
      return withModelRetryAndFallback(async (model) => {
        const response = await ai.models.generateContent({
          model,
          contents: `Create structured summaries for these pages of "${title}":\n\n${context}`,
          config: {
            systemInstruction:
              'You are an academic study assistant. Produce concise chapter/section summaries grounded strictly in the provided pages. Include accurate startPage and endPage integers.',
            thinkingConfig: { thinkingLevel: getThinkingLevelForModel(model) },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                sectionBrief: { type: Type.STRING },
                sectionDetailed: { type: Type.STRING },
                chapterSummaries: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      chapterTitle: { type: Type.STRING },
                      startPage: { type: Type.INTEGER },
                      endPage: { type: Type.INTEGER },
                      summary: { type: Type.STRING },
                      keyTakeaways: {
                        type: Type.ARRAY,
                        items: { type: Type.STRING },
                      },
                    },
                    required: ['chapterTitle', 'startPage', 'endPage', 'summary', 'keyTakeaways'],
                  },
                },
              },
              required: ['sectionBrief', 'sectionDetailed', 'chapterSummaries'],
            },
          },
        });
        return parseJsonResponse<any>(response.text);
      }, FAST_RETRY_OPTIONS);
    })
  );

  const chapterSummaries = chunkResults
    .flatMap((r) => (Array.isArray(r.chapterSummaries) ? r.chapterSummaries : []))
    .slice(0, 60)
    .map((cs) => ({
      chapterTitle: String(cs.chapterTitle || 'Section').slice(0, 140),
      startPage: clampPageRef(cs.startPage, totalPages),
      endPage: clampPageRef(Math.max(cs.startPage || 1, cs.endPage || 1), totalPages),
      summary: String(cs.summary || '').slice(0, 2000),
      keyTakeaways: Array.isArray(cs.keyTakeaways)
        ? cs.keyTakeaways.slice(0, 6).map((k: unknown) => String(k).slice(0, 300))
        : [],
    }));

  if (chunkResults.length === 1) {
    return {
      shortSummary: String(chunkResults[0].sectionBrief || '').slice(0, 14000),
      detailedSummary: String(chunkResults[0].sectionDetailed || '').slice(0, 40000),
      chapterSummaries,
    };
  }

  // Map-reduce synthesis for multi-chunk textbooks
  const combinedBriefs = chunkResults
    .map((r, i) => `Part ${i + 1} Brief: ${r.sectionBrief}\nPart ${i + 1} Details: ${r.sectionDetailed}`)
    .join('\n\n');

  const synth = await withModelRetryAndFallback(async (model) => {
    const response = await ai.models.generateContent({
      model,
      contents: `Synthesize a cohesive short summary (2-3 crisp paragraphs) and a comprehensive detailed study summary for "${title}" from these section summaries:\n\n${combinedBriefs}`,
      config: {
        systemInstruction:
          'Synthesize an accurate, clear student study guide from the provided section summaries without adding outside facts.',
        thinkingConfig: { thinkingLevel: getThinkingLevelForModel(model) },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            shortSummary: { type: Type.STRING },
            detailedSummary: { type: Type.STRING },
          },
          required: ['shortSummary', 'detailedSummary'],
        },
      },
    });
    return parseJsonResponse<any>(response.text);
  }, FAST_RETRY_OPTIONS);

  return {
    shortSummary: String(synth.shortSummary || '').slice(0, 14000),
    detailedSummary: String(synth.detailedSummary || '').slice(0, 40000),
    chapterSummaries,
  };
}

export async function explainConceptSimply(
  pagesInput: ExtractedPageInput[],
  title: string,
  concept: string
) {
  const ai = getAiClient();
  const retrieval = buildPageContext(pagesInput, concept, 28000);

  return withModelRetryAndFallback(async (model) => {
    const response = await ai.models.generateContent({
      model,
      contents: `Document: "${title}"\nConcept to simplify: "${concept}"\n\nRelevant document pages:\n${retrieval.contextText}`,
      config: {
        systemInstruction:
          'Explain the requested concept in plain, intuitive language suitable for a student seeing it for the first time. Ground the explanation in the uploaded document pages, provide a concrete everyday analogy, list 3-4 simple steps or takeaways, and cite the relevant page number(s). If the concept is not present in the document, state so honestly.',
        thinkingConfig: { thinkingLevel: getThinkingLevelForModel(model) },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            simpleExplanation: { type: Type.STRING },
            analogy: { type: Type.STRING },
            keyTakeaways: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            citations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  page: { type: Type.INTEGER },
                  excerpt: { type: Type.STRING },
                },
                required: ['page', 'excerpt'],
              },
            },
            grounded: { type: Type.BOOLEAN },
          },
          required: ['simpleExplanation', 'analogy', 'keyTakeaways', 'citations', 'grounded'],
        },
      },
    });

    const parsed = parseJsonResponse<any>(response.text);
    const validCitations = validateCitations(
      Array.isArray(parsed.citations) ? parsed.citations : [],
      retrieval.totalPages,
      retrieval.includedPages
    );
    return {
      simpleExplanation: String(parsed.simpleExplanation || ''),
      analogy: String(parsed.analogy || ''),
      keyTakeaways: Array.isArray(parsed.keyTakeaways)
        ? parsed.keyTakeaways.map((t: unknown) => String(t))
        : [],
      citations: validCitations,
      grounded: Boolean(parsed.grounded) && validCitations.length > 0,
    };
  }, FAST_RETRY_OPTIONS);
}

export async function generateAdaptiveQuizQuestions(params: {
  pages: ExtractedPageInput[];
  title: string;
  count: number;
  difficulty: 'easy' | 'medium' | 'hard' | 'adaptive';
  questionTypes: QuizQuestionType[];
  weakTopics: WeakTopicInput[];
  recentScorePercent?: number | null;
}) {
  const ai = getAiClient();
  const safeCount = Math.max(3, Math.min(20, params.count));
  const allowedTypes: QuizQuestionType[] = [
    ...new Set(
      params.questionTypes.filter((t): t is QuizQuestionType =>
        ['mcq', 'true_false', 'short_answer'].includes(t)
      )
    ),
  ];

  if (allowedTypes.length === 0) {
    throw new Error('At least one valid question type must be selected.');
  }

  const plan = computeAdaptivePlan({
    requestedDifficulty: params.difficulty,
    questionCount: safeCount,
    weakTopics: params.weakTopics,
    recentScorePercent: params.recentScorePercent,
  });

  const retrievalQuery =
    plan.targetedWeakTopics.length > 0
      ? plan.targetedWeakTopics.join(' ')
      : params.title;
  const retrieval = buildPageContext(params.pages, retrievalQuery, 28000);

  const adaptiveInstruction =
    plan.targetedWeakTopics.length > 0
      ? `ADAPTIVE FOCUS: Dedicate approximately ${plan.weakTopicQuota} of ${safeCount} questions specifically to the student's weak topics: ${plan.targetedWeakTopics.join(', ')}. Use the remaining ${plan.generalQuota} questions for broader comprehension.`
      : 'Distribute questions evenly across the major concepts in the provided pages.';

  const includesShortAnswer = allowedTypes.includes('short_answer');
  const itemProperties: Record<string, any> = {
    type: {
      type: Type.STRING,
      enum: allowedTypes,
    },
    prompt: { type: Type.STRING },
    options: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
    },
    correctAnswer: { type: Type.STRING },
    explanation: { type: Type.STRING },
    topic: { type: Type.STRING },
    pageRef: { type: Type.INTEGER },
  };
  const requiredFields = ['type', 'prompt', 'options', 'correctAnswer', 'explanation', 'topic', 'pageRef'];

  if (includesShortAnswer) {
    itemProperties.referenceAnswer = { type: Type.STRING };
    itemProperties.scoringRubric = {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          criterion: { type: Type.STRING },
          weight: { type: Type.NUMBER },
        },
        required: ['criterion', 'weight'],
      },
    };
    requiredFields.push('referenceAnswer', 'scoringRubric');
  }

  const collected: QuizQuestionInput[] = [];
  const maxGenerationPasses = 2;

  for (let pass = 0; pass < maxGenerationPasses && collected.length < safeCount; pass++) {
    const needed = safeCount - collected.length;
    const { systemInstruction, contents } = buildQuizGenerationPromptConfig({
      title: params.title,
      count: needed,
      effectiveDifficulty: plan.effectiveDifficulty,
      allowedTypes,
      adaptiveInstruction,
      contextText: retrieval.contextText,
      excludePrompts: collected.map((q) => q.prompt),
    });

    const generated = await withModelRetryAndFallback(async (model) => {
      const response = await ai.models.generateContent({
        model,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: getThinkingLevelForModel(model) },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: itemProperties,
                  required: requiredFields,
                },
              },
            },
            required: ['questions'],
          },
        },
      });
      return parseJsonResponse<any>(response.text);
    }, FAST_RETRY_OPTIONS);

    const rawList = Array.isArray(generated.questions) ? generated.questions : [];
    const accepted = filterAndNormalizeGeneratedQuestions({
      rawQuestions: rawList,
      allowedTypes,
      totalPages: retrieval.totalPages,
      maxCount: needed,
      startIndex: collected.length,
    });
    collected.push(...accepted);
  }

  if (collected.length === 0) {
    throw new Error(
      'Could not generate valid questions matching your selected question type(s). Please try again.'
    );
  }

  return {
    effectiveDifficulty: plan.effectiveDifficulty,
    targetedWeakTopics: plan.targetedWeakTopics,
    questions: collected.slice(0, safeCount),
  };
}

export async function gradeQuizSubmission(params: {
  questions: QuizQuestionInput[];
  answers: Array<{ questionId: string; answer: string }>;
  pages: ExtractedPageInput[];
}) {
  const ai = getAiClient();
  const answerMap = new Map(params.answers.map((a) => [a.questionId, a.answer ?? '']));
  const pages = normalizePages(params.pages);

  const gradingResults: QuestionGradeOutcome[] = await Promise.all(
    params.questions.map(async (q) => {
      const studentAnswer = (answerMap.get(q.id) ?? '').trim();

      if (q.type !== 'short_answer') {
        return gradeObjectiveQuestion(q, studentAnswer);
      }

      if (!studentAnswer) {
        return {
          questionId: q.id,
          earned: 0,
          maxPoints: 1,
          verdict: 'incorrect',
          matchedCriteria: [],
          missingCriteria: q.scoringRubric.map((r) => r.criterion),
          feedback: `No response was provided. Reference answer (Page ${q.pageRef}): ${q.referenceAnswer}`,
          gradingStatus: 'graded',
        };
      }

      const relevantPage =
        pages.find((p) => p.pageNumber === q.pageRef) ??
        pages[0] ?? { pageNumber: q.pageRef, text: '' };

      try {
        const aiGrade = await withModelRetryAndFallback(async (model) => {
          const response = await ai.models.generateContent({
            model,
            contents: JSON.stringify({
              question: q.prompt,
              referenceAnswer: q.referenceAnswer,
              scoringRubric: q.scoringRubric,
              sourceExcerpt: `[Page ${relevantPage.pageNumber}] ${relevantPage.text.slice(0, 3500)}`,
              studentAnswer,
            }),
            config: {
              systemInstruction:
                'You are an academic grader evaluating a student short-answer response against a scoring rubric and reference answer. Assign a numeric score from 0.0 to 1.0 (use 0.0 for wrong/irrelevant, 0.25-0.75 for partial understanding matching some rubric criteria, and 1.0 for complete mastery). List matchedCriteria and missingCriteria concisely, and write 1-2 sentences of constructive feedback referencing the source page.',
              thinkingConfig: { thinkingLevel: getThinkingLevelForModel(model) },
              responseMimeType: 'application/json',
              responseSchema: {
                type: Type.OBJECT,
                properties: {
                  score: { type: Type.NUMBER },
                  matchedCriteria: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  missingCriteria: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                  },
                  feedback: { type: Type.STRING },
                },
                required: ['score', 'matchedCriteria', 'missingCriteria', 'feedback'],
              },
            },
          });

          return parseJsonResponse<any>(response.text);
        }, FAST_RETRY_OPTIONS);

        const { earned, verdict } = normalizeSemanticScore(Number(aiGrade.score));
        return {
          questionId: q.id,
          earned,
          maxPoints: 1,
          verdict,
          matchedCriteria: Array.isArray(aiGrade.matchedCriteria)
            ? aiGrade.matchedCriteria.map(String).slice(0, 5)
            : [],
          missingCriteria: Array.isArray(aiGrade.missingCriteria)
            ? aiGrade.missingCriteria.map(String).slice(0, 5)
            : [],
          feedback: String(aiGrade.feedback || q.explanation).slice(0, 800),
          gradingStatus: 'graded',
        };
      } catch (error) {
        const errMsg = error instanceof Error ? error.message : 'Semantic grading request failed';
        return {
          questionId: q.id,
          earned: 0,
          maxPoints: 1,
          verdict: 'incorrect',
          matchedCriteria: [],
          missingCriteria: [],
          feedback: 'AI semantic grading temporarily failed for this item. Click "Retry AI Grading" to evaluate.',
          gradingStatus: 'pending_retry',
          errorMessage: errMsg,
        };
      }
    })
  );

  const summary = summarizeQuizOutcome(params.questions, gradingResults);
  return {
    gradingResults,
    ...summary,
  };
}

export async function generateStudyFlashcards(
  pagesInput: ExtractedPageInput[],
  title: string,
  count = 12
) {
  const ai = getAiClient();
  const safeCount = Math.max(4, Math.min(24, count));
  const retrieval = buildPageContext(pagesInput, title, 30000);

  const generated = await withModelRetryAndFallback(async (model) => {
    const response = await ai.models.generateContent({
      model,
      contents: `Create ${safeCount} active-recall flashcards for "${title}" from these pages:\n\n${retrieval.contextText}`,
      config: {
        systemInstruction:
          'Generate clear, concise Q&A flashcards for exam revision. Keep fronts focused on one question or term, backs clear and accurate, and attach the exact pageRef integer.',
        thinkingConfig: { thinkingLevel: getThinkingLevelForModel(model) },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            flashcards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  front: { type: Type.STRING },
                  back: { type: Type.STRING },
                  topic: { type: Type.STRING },
                  pageRef: { type: Type.INTEGER },
                },
                required: ['front', 'back', 'topic', 'pageRef'],
              },
            },
          },
          required: ['flashcards'],
        },
      },
    });
    return parseJsonResponse<any>(response.text);
  }, FAST_RETRY_OPTIONS);

  const list = Array.isArray(generated.flashcards) ? generated.flashcards : [];
  return list.slice(0, safeCount).map((card: any) => ({
    front: String(card.front || '').slice(0, 900),
    back: String(card.back || '').slice(0, 2500),
    topic: String(card.topic || 'Core Concepts').slice(0, 140),
    pageRef: clampPageRef(card.pageRef, retrieval.totalPages),
  }));
}

export async function streamGroundedChat(
  params: {
    pages: ExtractedPageInput[];
    title: string;
    question: string;
    history: Array<{ role: 'user' | 'assistant'; content: string }>;
  },
  res: Response
) {
  const ai = getAiClient();
  const retrieval = buildPageContext(params.pages, params.question, 34000);

  // Disable proxy buffering for instant time-to-first-token SSE transmission
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  const historyText = params.history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Student' : 'Assistant'}: ${m.content}`)
    .join('\n');

  const prompt = `Document Title: "${params.title}"
${historyText ? `\nRecent Conversation:\n${historyText}\n` : ''}
Retrieved Document Excerpts (${retrieval.mode === 'full' ? 'Full Document' : 'Most Relevant Pages'}):
${retrieval.contextText}

Student Question: ${params.question}`;

  let fullText = '';
  let clientDisconnected = false;
  res.on('close', () => {
    clientDisconnected = true;
  });

  await withModelRetryAndFallback(
    async (model) => {
      const stream = await ai.models.generateContentStream({
        model,
        contents: prompt,
        config: {
          systemInstruction:
            'You are Study Buddy, a strictly grounded academic tutor. Answer the student question using ONLY the provided document excerpts. Always include exact inline page citations formatted as [Page N] (for example: [Page 4]) for every factual claim. If the answer cannot be found in the provided document excerpts, reply clearly: "This information was not found in the uploaded document." and do NOT invent facts or cite pages.',
          thinkingConfig: { thinkingLevel: getThinkingLevelForModel(model) },
        },
      });

      for await (const chunk of stream) {
        if (clientDisconnected) break;
        const chunkText = chunk.text ?? '';
        if (chunkText) {
          fullText += chunkText;
          res.write(`data: ${JSON.stringify({ type: 'chunk', text: chunkText })}\n\n`);
        }
      }
    },
    {
      ...FAST_RETRY_OPTIONS,
      canRetry: () => fullText.length === 0 && !clientDisconnected,
    }
  );

  if (!clientDisconnected) {
    const refused = isRefusalResponse(fullText);
    const citations = refused
      ? []
      : extractCitationsFromAnswer(fullText, retrieval.totalPages, retrieval.includedPages);
    const grounded = !refused && citations.length > 0;

    res.write(
      `data: ${JSON.stringify({
        type: 'done',
        citations,
        grounded,
        retrievedPages: [...retrieval.includedPages].sort((a, b) => a - b),
      })}\n\n`
    );
    res.end();
  }
}

export async function generatePersonalizedStudyPlan(input: PlannerGenerationInput) {
  const ai = getAiClient();
  const targetDates = computeTargetStudyDates(
    input.todayIso,
    input.examDate,
    input.preferredDays,
    14
  );

  const { systemInstruction, contents } = buildStudyPlannerPromptConfig(input, targetDates);

  const rawPlan = await withModelRetryAndFallback(async (model) => {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: getThinkingLevelForModel(model) },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            planTitle: { type: Type.STRING },
            adaptiveSummary: { type: Type.STRING },
            aiRecommendations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            tasks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  date: { type: Type.STRING },
                  topic: { type: Type.STRING },
                  subject: { type: Type.STRING },
                  activityType: {
                    type: Type.STRING,
                    enum: ['study', 'revision', 'practice_quiz', 'flashcards', 'mock_review'],
                  },
                  durationMinutes: { type: Type.INTEGER },
                  priority: {
                    type: Type.STRING,
                    enum: ['high', 'medium', 'low'],
                  },
                  documentId: { type: Type.STRING },
                  chapterRef: { type: Type.STRING },
                  notes: { type: Type.STRING },
                },
                required: [
                  'date',
                  'topic',
                  'subject',
                  'activityType',
                  'durationMinutes',
                  'priority',
                  'documentId',
                  'chapterRef',
                  'notes',
                ],
              },
            },
          },
          required: ['planTitle', 'adaptiveSummary', 'aiRecommendations', 'tasks'],
        },
      },
    });
    return parseJsonResponse<any>(response.text);
  }, FAST_RETRY_OPTIONS);

  const normalized = normalizeGeneratedStudyPlan({
    rawPlan,
    input,
    targetDates,
  });

  if (normalized.tasks.length === 0) {
    throw new Error('Could not generate study tasks for the selected preferences. Please try again.');
  }

  return normalized;
}

export async function streamTutorAgentChat(
  params: {
    message: string;
    history: TutorHistoryTurn[];
    difficultyLevel: TutorDifficultyLevel;
    subjectFocus: string;
    images?: TutorPromptImage[];
  },
  res: Response
) {
  const ai = getAiClient();
  const { systemInstruction, contents } = buildTutorAgentPromptConfig(params);

  // Disable proxy buffering for instant time-to-first-token SSE transmission
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') {
    res.flushHeaders();
  }

  let fullText = '';
  let clientDisconnected = false;
  res.on('close', () => {
    clientDisconnected = true;
  });

  await withModelRetryAndFallback(
    async (model) => {
      // gemini-3.1-flash-lite uses ThinkingLevel.MINIMAL to eliminate thinking latency completely.
      // gemini-4-hydrogen fallback uses ThinkingLevel.LOW.
      const thinkingLevel =
        model === TUTOR_FAST_MODEL_ID ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;

      const stream = await ai.models.generateContentStream({
        model,
        contents,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel },
        },
      });

      for await (const chunk of stream) {
        if (clientDisconnected) break;
        const chunkText = chunk.text ?? '';
        if (chunkText) {
          fullText += chunkText;
          res.write(`data: ${JSON.stringify({ type: 'chunk', text: chunkText })}\n\n`);
        }
      }
    },
    {
      models: TUTOR_MODELS,
      maxRetriesPerModel: 1,
      baseDelayMs: 400,
      canRetry: () => fullText.length === 0 && !clientDisconnected,
    }
  );

  if (!clientDisconnected) {
    res.write(`data: ${JSON.stringify({ type: 'done', fullText })}\n\n`);
    res.end();
  }
}



