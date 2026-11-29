import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildQuizPerformanceSignature,
  buildStudyPlannerPromptConfig,
  computeTargetStudyDates,
  detectAdaptationReasons,
  normalizeGeneratedStudyPlan,
  type PlannerGenerationInput,
} from '../server/studyPlanner.ts';

test('computeTargetStudyDates schedules strictly on preferred days within exam horizon', () => {
  // 2026-11-30 is Monday
  const dates = computeTargetStudyDates('2026-11-30', '2026-12-06', ['Mon', 'Wed', 'Fri'], 14);
  assert.deepEqual(
    dates.map((d) => d.dayOfWeek),
    ['Mon', 'Wed', 'Fri']
  );
  assert.deepEqual(
    dates.map((d) => d.date),
    ['2026-11-30', '2026-12-02', '2026-12-04']
  );
});

test('buildQuizPerformanceSignature and detectAdaptationReasons trigger on quiz drops, topic mastery, and missed tasks', () => {
  const sigInitial = buildQuizPerformanceSignature({
    quizzes: [{ status: 'completed', scorePercent: 60 }],
    weakTopics: [{ topic: 'SQL Joins', accuracy: 50, attempts: 2 }],
  });

  const sigImproved = buildQuizPerformanceSignature({
    quizzes: [
      { status: 'completed', scorePercent: 60 },
      { status: 'completed', scorePercent: 90 },
    ],
    weakTopics: [{ topic: 'SQL Joins', accuracy: 82, attempts: 4 }],
  });

  assert.notEqual(sigInitial, sigImproved);

  const missedDetection = detectAdaptationReasons({
    plan: {
      tasks: [
        {
          id: 't1',
          date: '2026-11-27',
          dayOfWeek: 'Fri',
          topic: 'Normalization',
          subject: 'Databases',
          activityType: 'revision',
          durationMinutes: 40,
          priority: 'high',
          completed: false,
          completedAt: '',
          documentId: '',
          chapterRef: 'Ch. 2',
          notes: '',
        },
      ],
      lastQuizSignature: sigInitial,
      weakTopicsSnapshot: ['SQL Joins'],
      masteredTopicsSnapshot: [],
    },
    todayIso: '2026-11-29',
    currentSignature: sigImproved,
    currentWeakTopics: [],
    currentMasteredTopics: [{ topic: 'SQL Joins', accuracy: 82 }],
    recentQuizzes: [{ status: 'completed', scorePercent: 90 }],
  });

  assert.equal(missedDetection.needsAdaptation, true);
  assert.equal(missedDetection.missedTasks.length, 1);
  assert.ok(missedDetection.reasons.some((r) => r.includes('missed')));
  assert.ok(missedDetection.reasons.some((r) => r.includes('improved')));
});

test('buildStudyPlannerPromptConfig supports zero uploaded PDFs using manual subjects and goals', () => {
  const input: PlannerGenerationInput = {
    examDate: '2026-12-10',
    subjects: ['Computer Networks', 'Database Normalization'],
    dailyStudyMinutes: 90,
    preferredDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    studyGoals: 'Master TCP congestion control and 3NF decomposition',
    todayIso: '2026-11-30',
    mode: 'generate',
    reason: 'Initial plan',
    weakTopics: [],
    masteredTopics: [],
    recentQuizzes: [],
    documents: [],
    completedTasks: [],
    missedTasks: [],
  };

  const targetDates = computeTargetStudyDates(input.todayIso, input.examDate, input.preferredDays, 14);
  const promptConfig = buildStudyPlannerPromptConfig(input, targetDates);

  assert.ok(promptConfig.systemInstruction.includes('90 minutes'));
  assert.ok(promptConfig.contents.includes('Computer Networks'));
  assert.ok(promptConfig.contents.includes('Master TCP congestion control'));
});

test('normalizeGeneratedStudyPlan enforces daily budget, preserves completed tasks, and resolves documentIds', () => {
  const input: PlannerGenerationInput = {
    examDate: '2026-12-06',
    subjects: ['Databases', 'Computer Networks'],
    dailyStudyMinutes: 60,
    preferredDays: ['Mon', 'Tue', 'Wed'],
    studyGoals: 'Ace final exam',
    todayIso: '2026-11-30',
    mode: 'adapt',
    reason: 'Adapt schedule',
    weakTopics: [],
    masteredTopics: [],
    recentQuizzes: [],
    documents: [
      {
        id: 'doc_db_1',
        title: 'Databases Textbook',
        chapters: [{ title: 'Indexing', startPage: 1, endPage: 15 }],
        importantTopics: [],
      },
    ],
    completedTasks: [
      {
        id: 'done_1',
        date: '2026-11-30',
        dayOfWeek: 'Mon',
        topic: 'ER Diagrams',
        subject: 'Databases',
        activityType: 'study',
        durationMinutes: 25,
        priority: 'medium',
        completed: true,
        completedAt: '2026-11-30T10:00:00Z',
        documentId: 'doc_db_1',
        chapterRef: 'Ch. 1',
        notes: 'Completed earlier',
      },
    ],
    missedTasks: [],
  };

  const targetDates = computeTargetStudyDates('2026-11-30', '2026-12-06', ['Mon', 'Tue', 'Wed'], 14);
  const normalized = normalizeGeneratedStudyPlan({
    rawPlan: {
      planTitle: 'Finals Sprint',
      adaptiveSummary: 'Kept completed ER Diagrams and reallocated remaining time.',
      aiRecommendations: ['Focus on Database Indexing before Networks.'],
      tasks: [
        {
          date: '2026-11-30',
          topic: 'Database revision',
          subject: 'Databases',
          activityType: 'revision',
          durationMinutes: 50, // exceeds 35 remaining on Mon -> should clamp or spill cleanly
          priority: 'high',
          documentId: '',
          chapterRef: 'Ch. 2',
          notes: 'Review B-Trees',
        },
        {
          date: '2026-12-01',
          topic: 'Database practice quiz',
          subject: 'Databases',
          activityType: 'practice_quiz',
          durationMinutes: 30,
          priority: 'high',
          documentId: 'doc_db_1',
          chapterRef: 'Ch. 2',
          notes: 'Timed quiz',
        },
      ],
    },
    input,
    targetDates,
  });

  // Completed task preserved
  assert.ok(normalized.tasks.some((t) => t.id === 'done_1' && t.completed));

  // Monday total minutes <= 60
  const mondayTotal = normalized.tasks
    .filter((t) => t.date === '2026-11-30')
    .reduce((sum, t) => sum + t.durationMinutes, 0);
  assert.ok(mondayTotal <= 60, `Expected Monday <= 60 mins, got ${mondayTotal}`);

  // Document ID matched automatically for Databases task
  const dbTask = normalized.tasks.find((t) => t.topic === 'Database revision');
  assert.equal(dbTask?.documentId, 'doc_db_1');
});
