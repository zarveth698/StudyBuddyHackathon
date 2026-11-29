export interface WeakTopicInput {
  topic: string;
  attempts: number;
  correctCount: number;
  accuracy: number;
}

export interface AdaptivePlan {
  effectiveDifficulty: 'easy' | 'medium' | 'hard';
  targetedWeakTopics: string[];
  weakTopicQuota: number;
  generalQuota: number;
}

export interface RubricCriterionInput {
  criterion: string;
  weight: number;
}

export interface QuizQuestionInput {
  id: string;
  type: 'mcq' | 'true_false' | 'short_answer';
  prompt: string;
  options: string[];
  correctAnswer: string;
  referenceAnswer: string;
  scoringRubric: RubricCriterionInput[];
  explanation: string;
  topic: string;
  pageRef: number;
}

export interface QuestionGradeOutcome {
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

export function computeAdaptivePlan(params: {
  requestedDifficulty: 'easy' | 'medium' | 'hard' | 'adaptive';
  questionCount: number;
  weakTopics: WeakTopicInput[];
  recentScorePercent?: number | null;
}): AdaptivePlan {
  const { requestedDifficulty, questionCount, weakTopics, recentScorePercent } = params;

  const prioritizedWeak = [...weakTopics]
    .filter((w) => w.topic.trim().length > 0 && w.accuracy < 75)
    .sort((a, b) => a.accuracy - b.accuracy || b.attempts - a.attempts)
    .slice(0, 4)
    .map((w) => w.topic);

  let effectiveDifficulty: 'easy' | 'medium' | 'hard';
  if (requestedDifficulty === 'adaptive') {
    if (typeof recentScorePercent === 'number' && !Number.isNaN(recentScorePercent)) {
      if (recentScorePercent < 55) {
        effectiveDifficulty = 'easy';
      } else if (recentScorePercent <= 80) {
        effectiveDifficulty = 'medium';
      } else {
        effectiveDifficulty = 'hard';
      }
    } else if (prioritizedWeak.length > 0) {
      const avgWeakAcc =
        weakTopics
          .filter((w) => prioritizedWeak.includes(w.topic))
          .reduce((s, w) => s + w.accuracy, 0) / prioritizedWeak.length;
      effectiveDifficulty = avgWeakAcc < 50 ? 'easy' : 'medium';
    } else {
      effectiveDifficulty = 'medium';
    }
  } else {
    effectiveDifficulty = requestedDifficulty;
  }

  const weakTopicQuota =
    prioritizedWeak.length > 0 ? Math.max(1, Math.round(questionCount * 0.6)) : 0;
  const generalQuota = Math.max(0, questionCount - weakTopicQuota);

  return {
    effectiveDifficulty,
    targetedWeakTopics: prioritizedWeak,
    weakTopicQuota,
    generalQuota,
  };
}

export function gradeObjectiveQuestion(
  question: QuizQuestionInput,
  studentAnswer: string
): QuestionGradeOutcome {
  const normalizedStudent = studentAnswer.trim().toLowerCase();
  const normalizedCorrect = question.correctAnswer.trim().toLowerCase();
  const isCorrect = normalizedStudent.length > 0 && normalizedStudent === normalizedCorrect;

  return {
    questionId: question.id,
    earned: isCorrect ? 1 : 0,
    maxPoints: 1,
    verdict: isCorrect ? 'correct' : 'incorrect',
    matchedCriteria: isCorrect ? ['Selected the verified correct answer'] : [],
    missingCriteria: isCorrect ? [] : [`Expected answer: ${question.correctAnswer}`],
    feedback: question.explanation || (isCorrect ? 'Correct!' : `Correct answer: ${question.correctAnswer}`),
    gradingStatus: 'graded',
  };
}

export function normalizeSemanticScore(rawScore: number): {
  earned: number;
  verdict: 'correct' | 'partial' | 'incorrect';
} {
  const clamped = Math.max(0, Math.min(1, Number(rawScore) || 0));
  // Snap to quarter-point partial credit increments (0, 0.25, 0.5, 0.75, 1)
  const earned = Math.round(clamped * 4) / 4;
  const verdict =
    earned >= 0.85 ? 'correct' : earned >= 0.25 ? 'partial' : 'incorrect';
  return { earned, verdict };
}

export type QuizQuestionType = 'mcq' | 'true_false' | 'short_answer';

export function normalizeQuestionType(rawType: unknown): QuizQuestionType | null {
  if (typeof rawType !== 'string') return null;
  const cleaned = rawType.trim().toLowerCase().replace(/[\s\-/]+/g, '_');
  if (cleaned === 'mcq' || cleaned === 'multiple_choice' || cleaned === 'multiplechoice') {
    return 'mcq';
  }
  if (cleaned === 'true_false' || cleaned === 'tf' || cleaned === 'boolean') {
    return 'true_false';
  }
  if (cleaned === 'short_answer' || cleaned === 'shortanswer' || cleaned === 'open_ended') {
    return 'short_answer';
  }
  return null;
}

export function buildQuizGenerationPromptConfig(params: {
  title: string;
  count: number;
  effectiveDifficulty: 'easy' | 'medium' | 'hard';
  allowedTypes: QuizQuestionType[];
  adaptiveInstruction: string;
  contextText: string;
  excludePrompts?: string[];
}) {
  const uniqueTypes = [...new Set(params.allowedTypes)];
  const includesShortAnswer = uniqueTypes.includes('short_answer');
  const typeRules: string[] = [];

  if (uniqueTypes.includes('mcq')) {
    typeRules.push(
      includesShortAnswer
        ? 'For "mcq": set type="mcq", supply 4 distinct choices in "options", set "correctAnswer" to match one option verbatim, set "referenceAnswer" to that same answer, and set "scoringRubric" to [].'
        : 'For "mcq": set type="mcq", supply 4 distinct choices in "options", and set "correctAnswer" to match one option verbatim.'
    );
  }
  if (uniqueTypes.includes('true_false')) {
    typeRules.push(
      includesShortAnswer
        ? 'For "true_false": set type="true_false", set "options" to ["True", "False"], set "correctAnswer" to "True" or "False", set "referenceAnswer" to that same value, and set "scoringRubric" to [].'
        : 'For "true_false": set type="true_false", set "options" to ["True", "False"], and set "correctAnswer" to "True" or "False".'
    );
  }
  if (includesShortAnswer) {
    typeRules.push(
      'For "short_answer": set type="short_answer", set "options" to [], set "correctAnswer" to "", provide a concise "referenceAnswer", and provide a "scoringRubric" array of 2-3 criteria with numeric weights summing to 1.0.'
    );
  }

  const strictScopeRule =
    uniqueTypes.length === 1
      ? `STRICT QUESTION TYPE REQUIREMENT: Every single one of the ${params.count} questions MUST have type="${uniqueTypes[0]}". Do NOT generate any other question type.`
      : `STRICT QUESTION TYPE REQUIREMENT: Generate ONLY questions whose "type" is one of: ${uniqueTypes.join(', ')}. Include a balanced mix of ONLY these selected types and NEVER generate any unselected question type.`;

  const exclusionBlock =
    params.excludePrompts && params.excludePrompts.length > 0
      ? `\nDo NOT repeat or paraphrase any of these already-generated questions:\n${params.excludePrompts
          .map((p, i) => `${i + 1}. ${p}`)
          .join('\n')}\n`
      : '';

  const systemInstruction = [
    'You are a fast, precise exam-prep quiz author. Ground every question in the provided pages with an accurate pageRef integer and keep explanations to 1 concise sentence.',
    strictScopeRule,
    ...typeRules,
  ].join(' ');

  const contents = `Generate exactly ${params.count} quiz questions at ${params.effectiveDifficulty.toUpperCase()} difficulty from "${params.title}".
Selected question type(s) ONLY: ${uniqueTypes.join(', ')}
${params.adaptiveInstruction}${exclusionBlock}

Document pages:
${params.contextText}`;

  return { systemInstruction, contents, uniqueTypes };
}

export function filterAndNormalizeGeneratedQuestions(params: {
  rawQuestions: unknown[];
  allowedTypes: QuizQuestionType[];
  totalPages: number;
  maxCount: number;
  startIndex?: number;
}): QuizQuestionInput[] {
  const allowedSet = new Set<QuizQuestionType>(params.allowedTypes);
  const startIndex = params.startIndex ?? 0;
  const normalized: QuizQuestionInput[] = [];

  for (const item of params.rawQuestions) {
    if (normalized.length >= params.maxCount) break;
    if (!item || typeof item !== 'object') continue;
    const q = item as Record<string, unknown>;

    const qType = normalizeQuestionType(q.type);
    if (!qType || !allowedSet.has(qType)) {
      continue;
    }

    const prompt = String(q.prompt || '').trim().slice(0, 600);
    if (!prompt) continue;

    let options: string[] = [];
    let correctAnswer = String(q.correctAnswer || '').trim();
    let referenceAnswer = String(q.referenceAnswer || '').trim();
    let scoringRubric: RubricCriterionInput[] = [];

    if (qType === 'mcq') {
      const rawOpts = Array.isArray(q.options)
        ? q.options.map((o) => String(o || '').trim()).filter((o) => o.length > 0)
        : [];
      const dedupedOpts: string[] = [];
      for (const opt of rawOpts) {
        if (!dedupedOpts.some((existing) => existing.toLowerCase() === opt.toLowerCase())) {
          dedupedOpts.push(opt);
        }
      }
      if (dedupedOpts.length < 2) {
        continue;
      }
      options = dedupedOpts.slice(0, 4);
      const exactMatch = options.find((o) => o === correctAnswer);
      const ciMatch = options.find((o) => o.toLowerCase() === correctAnswer.toLowerCase());
      correctAnswer = exactMatch ?? ciMatch ?? options[0];
      referenceAnswer = correctAnswer.slice(0, 800);
      scoringRubric = [];
    } else if (qType === 'true_false') {
      const lowerAns = correctAnswer.toLowerCase();
      if (!lowerAns.startsWith('t') && !lowerAns.startsWith('f')) {
        continue;
      }
      options = ['True', 'False'];
      correctAnswer = lowerAns.startsWith('f') ? 'False' : 'True';
      referenceAnswer = correctAnswer;
      scoringRubric = [];
    } else {
      options = [];
      const fallbackRef = referenceAnswer || correctAnswer || String(q.explanation || '').trim();
      if (!fallbackRef) {
        continue;
      }
      correctAnswer = '';
      referenceAnswer = fallbackRef.slice(0, 800);
      scoringRubric =
        Array.isArray(q.scoringRubric) && q.scoringRubric.length > 0
          ? q.scoringRubric.slice(0, 4).map((r: any) => ({
              criterion: String(r?.criterion || 'Addresses core concept'),
              weight: Number(r?.weight) > 0 ? Number(r.weight) : 0.5,
            }))
          : [{ criterion: 'Captures the core definition or mechanism from the text', weight: 1.0 }];
    }

    const rawPage = Math.round(Number(q.pageRef) || 1);
    const pageRef = Math.max(1, Math.min(Math.max(1, params.totalPages), rawPage));

    normalized.push({
      id: `q_${startIndex + normalized.length + 1}`,
      type: qType,
      prompt,
      options,
      correctAnswer,
      referenceAnswer,
      scoringRubric,
      explanation: String(q.explanation || '').trim().slice(0, 800),
      topic: String(q.topic || 'Core Concepts').trim().slice(0, 120) || 'Core Concepts',
      pageRef,
    });
  }

  return normalized;
}

export function summarizeQuizOutcome(
  questions: QuizQuestionInput[],
  results: QuestionGradeOutcome[]
) {
  const pendingCount = results.filter((r) => r.gradingStatus === 'pending_retry').length;
  const totalPossible = questions.length;
  const totalEarned = results.reduce((sum, r) => sum + r.earned, 0);
  const scorePercent =
    totalPossible > 0 ? Math.round((totalEarned / totalPossible) * 100) : 0;

  const topicStats = new Map<string, { earned: number; total: number }>();
  for (const q of questions) {
    const result = results.find((r) => r.questionId === q.id);
    if (!result || result.gradingStatus !== 'graded') continue;
    const topic = q.topic || 'General';
    const curr = topicStats.get(topic) ?? { earned: 0, total: 0 };
    curr.earned += result.earned;
    curr.total += 1;
    topicStats.set(topic, curr);
  }

  const weakTopicsDetected: string[] = [];
  for (const [topic, stat] of topicStats.entries()) {
    if (stat.total > 0 && stat.earned / stat.total < 0.7) {
      weakTopicsDetected.push(topic);
    }
  }

  return {
    status: pendingCount > 0 ? ('pending_retry' as const) : ('completed' as const),
    totalEarned: Number(totalEarned.toFixed(2)),
    totalPossible,
    scorePercent,
    weakTopicsDetected,
  };
}
