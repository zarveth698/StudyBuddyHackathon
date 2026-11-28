import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildQuizGenerationPromptConfig,
  computeAdaptivePlan,
  filterAndNormalizeGeneratedQuestions,
  gradeObjectiveQuestion,
  normalizeQuestionType,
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

test('filterAndNormalizeGeneratedQuestions strictly retains only selected question types', () => {
  const mixedRaw = [
    {
      type: 'mcq',
      prompt: 'Which organelle produces ATP?',
      options: ['Nucleus', 'Mitochondria', 'Golgi', 'Ribosome'],
      correctAnswer: 'Mitochondria',
      referenceAnswer: 'Mitochondria',
      scoringRubric: [],
      explanation: 'Mitochondria generate ATP (Page 1).',
      topic: 'Cell Biology',
      pageRef: 1,
    },
    {
      type: 'true_false',
      prompt: 'Ribosomes contain DNA.',
      options: ['True', 'False'],
      correctAnswer: 'False',
      referenceAnswer: 'False',
      scoringRubric: [],
      explanation: 'Ribosomes are made of rRNA and protein (Page 2).',
      topic: 'Cell Biology',
      pageRef: 2,
    },
    {
      type: 'short_answer',
      prompt: 'Explain the role of the cell membrane.',
      options: [],
      correctAnswer: '',
      referenceAnswer: 'Regulates transport of molecules into and out of the cell.',
      scoringRubric: [{ criterion: 'Mentions selective permeability', weight: 1 }],
      explanation: 'Described on Page 3.',
      topic: 'Cell Biology',
      pageRef: 3,
    },
    {
      type: 'mcq',
      prompt: 'Malformed MCQ missing options',
      options: ['Only One Option'],
      correctAnswer: 'Only One Option',
      referenceAnswer: '',
      scoringRubric: [],
      explanation: '',
      topic: 'Cell Biology',
      pageRef: 1,
    },
  ];

  // 1. MCQ only -> strictly MCQs, drops true_false, short_answer, and malformed MCQ
  const mcqOnly = filterAndNormalizeGeneratedQuestions({
    rawQuestions: mixedRaw,
    allowedTypes: ['mcq'],
    totalPages: 5,
    maxCount: 5,
  });
  assert.equal(mcqOnly.length, 1);
  assert.equal(mcqOnly[0].type, 'mcq');
  assert.equal(mcqOnly[0].options.length, 4);

  // 2. True/False only -> strictly True/False
  const tfOnly = filterAndNormalizeGeneratedQuestions({
    rawQuestions: mixedRaw,
    allowedTypes: ['true_false'],
    totalPages: 5,
    maxCount: 5,
  });
  assert.equal(tfOnly.length, 1);
  assert.equal(tfOnly[0].type, 'true_false');
  assert.deepEqual(tfOnly[0].options, ['True', 'False']);

  // 3. Short Answer only -> strictly Short Answer
  const shortOnly = filterAndNormalizeGeneratedQuestions({
    rawQuestions: mixedRaw,
    allowedTypes: ['short_answer'],
    totalPages: 5,
    maxCount: 5,
  });
  assert.equal(shortOnly.length, 1);
  assert.equal(shortOnly[0].type, 'short_answer');
  assert.deepEqual(shortOnly[0].options, []);

  // 4. Multi-select (MCQ + Short Answer) -> excludes True/False
  const multi = filterAndNormalizeGeneratedQuestions({
    rawQuestions: mixedRaw,
    allowedTypes: ['mcq', 'short_answer'],
    totalPages: 5,
    maxCount: 5,
  });
  assert.deepEqual(
    multi.map((q) => q.type),
    ['mcq', 'short_answer']
  );

  // 5. Type alias normalization works cleanly
  assert.equal(normalizeQuestionType('Multiple Choice'), 'mcq');
  assert.equal(normalizeQuestionType('True/False'), 'true_false');
  assert.equal(normalizeQuestionType('Short Answer'), 'short_answer');
  assert.equal(normalizeQuestionType('essay'), null);
});

test('buildQuizGenerationPromptConfig scopes systemInstruction solely to selected types', () => {
  const tfPrompt = buildQuizGenerationPromptConfig({
    title: 'Biology Notes',
    count: 10,
    effectiveDifficulty: 'hard',
    allowedTypes: ['true_false'],
    adaptiveInstruction: 'Focus on Genetics.',
    contextText: '[Page 1] DNA replication...',
  });

  assert.match(tfPrompt.systemInstruction, /type="true_false"/);
  assert.doesNotMatch(tfPrompt.systemInstruction, /For "mcq"/);
  assert.doesNotMatch(tfPrompt.systemInstruction, /For "short_answer"/);
  assert.match(tfPrompt.contents, /10 quiz questions at HARD difficulty/);
});
