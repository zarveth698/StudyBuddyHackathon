import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeAdaptivePlan,
  gradeObjectiveQuestion,
  normalizeSemanticScore,
  summarizeQuizOutcome,
  type QuizQuestionInput,
} from '../server/adaptiveQuiz.ts';

test('computeAdaptivePlan steps difficulty and allocates 60% quota to weak topics', () => {
  const lowScorePlan = computeAdaptivePlan({
    requestedDifficulty: 'adaptive',
    questionCount: 10,
    weakTopics: [
      { topic: 'Thermodynamics', attempts: 5, correctCount: 2, accuracy: 40 },
      { topic: 'Kinematics', attempts: 4, correctCount: 2, accuracy: 50 },
      { topic: 'Optics', attempts: 4, correctCount: 4, accuracy: 100 },
    ],
    recentScorePercent: 45,
  });

  assert.equal(lowScorePlan.effectiveDifficulty, 'easy');
  assert.deepEqual(lowScorePlan.targetedWeakTopics, ['Thermodynamics', 'Kinematics']);
  assert.equal(lowScorePlan.weakTopicQuota, 6);
  assert.equal(lowScorePlan.generalQuota, 4);

  const highScorePlan = computeAdaptivePlan({
    requestedDifficulty: 'adaptive',
    questionCount: 5,
    weakTopics: [],
    recentScorePercent: 92,
  });
  assert.equal(highScorePlan.effectiveDifficulty, 'hard');
  assert.equal(highScorePlan.weakTopicQuota, 0);
});

test('gradeObjectiveQuestion evaluates MCQ and True/False accurately', () => {
  const mcq: QuizQuestionInput = {
    id: 'q_1',
    type: 'mcq',
    prompt: 'What is the SI unit of energy?',
    options: ['Watt', 'Joule', 'Newton', 'Pascal'],
    correctAnswer: 'Joule',
    referenceAnswer: 'Joule',
    scoringRubric: [],
    explanation: 'Energy is measured in Joules (Page 12).',
    topic: 'Work and Energy',
    pageRef: 12,
  };

  assert.equal(gradeObjectiveQuestion(mcq, 'Joule').earned, 1);
  assert.equal(gradeObjectiveQuestion(mcq, 'Joule').verdict, 'correct');
  assert.equal(gradeObjectiveQuestion(mcq, 'Watt').earned, 0);
  assert.equal(gradeObjectiveQuestion(mcq, 'Watt').verdict, 'incorrect');
});

test('normalizeSemanticScore computes quarter-point partial credit and verdicts', () => {
  assert.deepEqual(normalizeSemanticScore(0.95), { earned: 1, verdict: 'correct' });
  assert.deepEqual(normalizeSemanticScore(0.55), { earned: 0.5, verdict: 'partial' });
  assert.deepEqual(normalizeSemanticScore(0.25), { earned: 0.25, verdict: 'partial' });
  assert.deepEqual(normalizeSemanticScore(0.1), { earned: 0, verdict: 'incorrect' });
});

test('summarizeQuizOutcome preserves pending_retry status and detects weak topics', () => {
  const questions: QuizQuestionInput[] = [
    {
      id: 'q_1',
      type: 'mcq',
      prompt: 'Q1',
      options: ['A', 'B'],
      correctAnswer: 'A',
      referenceAnswer: 'A',
      scoringRubric: [],
      explanation: '',
      topic: 'Derivatives',
      pageRef: 2,
    },
    {
      id: 'q_2',
      type: 'short_answer',
      prompt: 'Q2',
      options: [],
      correctAnswer: '',
      referenceAnswer: 'Chain rule explanation',
      scoringRubric: [{ criterion: 'States outer * inner derivative', weight: 1 }],
      explanation: '',
      topic: 'Chain Rule',
      pageRef: 4,
    },
  ];

  const partialFailure = summarizeQuizOutcome(questions, [
    {
      questionId: 'q_1',
      earned: 0,
      maxPoints: 1,
      verdict: 'incorrect',
      matchedCriteria: [],
      missingCriteria: ['Expected A'],
      feedback: 'Incorrect',
      gradingStatus: 'graded',
    },
    {
      questionId: 'q_2',
      earned: 0,
      maxPoints: 1,
      verdict: 'incorrect',
      matchedCriteria: [],
      missingCriteria: [],
      feedback: 'Retry needed',
      gradingStatus: 'pending_retry',
      errorMessage: '429',
    },
  ]);

  assert.equal(partialFailure.status, 'pending_retry');
  assert.deepEqual(partialFailure.weakTopicsDetected, ['Derivatives']);

  const completed = summarizeQuizOutcome(questions, [
    {
      questionId: 'q_1',
      earned: 1,
      maxPoints: 1,
      verdict: 'correct',
      matchedCriteria: ['A'],
      missingCriteria: [],
      feedback: 'Good',
      gradingStatus: 'graded',
    },
    {
      questionId: 'q_2',
      earned: 0.5,
      maxPoints: 1,
      verdict: 'partial',
      matchedCriteria: ['Partial'],
      missingCriteria: ['Missing detail'],
      feedback: 'Partial credit',
      gradingStatus: 'graded',
    },
  ]);

  assert.equal(completed.status, 'completed');
  assert.equal(completed.scorePercent, 75);
  assert.deepEqual(completed.weakTopicsDetected, ['Chain Rule']);
});
