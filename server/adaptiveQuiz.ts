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
