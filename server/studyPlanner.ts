export type Weekday = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export type PlannerActivityType =
  | 'study'
  | 'revision'
  | 'practice_quiz'
  | 'flashcards'
  | 'mock_review';

export type PlannerPriority = 'high' | 'medium' | 'low';

export const ALL_WEEKDAYS: readonly Weekday[] = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
] as const;

export interface PlannerTopicMetric {
  topic: string;
  documentId: string;
  documentTitle: string;
  accuracy: number;
  attempts: number;
}

export interface PlannerDocumentSummary {
  id: string;
  title: string;
  chapters: Array<{ title: string; startPage: number; endPage: number }>;
  importantTopics: Array<{ title: string; chapter: string; examPriority: 'high' | 'medium' }>;
}

export interface PlannerQuizSummary {
  documentTitle: string;
  effectiveDifficulty: string;
  scorePercent: number;
  weakTopicsDetected: string[];
  status: string;
}

export interface PlannerTaskRecord {
  id: string;
  date: string;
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

export interface PlannerGenerationInput {
  examDate: string;
  subjects: string[];
  dailyStudyMinutes: number;
  preferredDays: Weekday[];
  studyGoals: string;
  todayIso: string;
  mode: 'generate' | 'adapt';
  reason: string;
  weakTopics: PlannerTopicMetric[];
  masteredTopics: PlannerTopicMetric[];
  recentQuizzes: PlannerQuizSummary[];
  documents: PlannerDocumentSummary[];
  completedTasks: PlannerTaskRecord[];
  missedTasks: PlannerTaskRecord[];
}

export function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export function parseIsoDateUtc(dateIso: string): Date {
  const [y, m, d] = dateIso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}

export function formatUtcDateIso(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getWeekdayLabel(dateIso: string): Weekday {
  const dt = parseIsoDateUtc(dateIso);
  // JS getUTCDay(): 0 = Sun, 1 = Mon, ... 6 = Sat
  const map: Weekday[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return map[dt.getUTCDay()];
}

export function addDaysIso(dateIso: string, days: number): string {
  const dt = parseIsoDateUtc(dateIso);
  dt.setUTCDate(dt.getUTCDate() + days);
  return formatUtcDateIso(dt);
}

export function daysBetweenIso(startIso: string, endIso: string): number {
  const start = parseIsoDateUtc(startIso).getTime();
  const end = parseIsoDateUtc(endIso).getTime();
  return Math.round((end - start) / 86400000);
}

export function sanitizePreferredDays(days: unknown): Weekday[] {
  if (!Array.isArray(days)) return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  const valid = days.filter((d): d is Weekday =>
    ALL_WEEKDAYS.includes(d as Weekday)
  );
  const unique = [...new Set(valid)];
  return unique.length > 0 ? unique : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
}

export function computeTargetStudyDates(
  todayIso: string,
  examDateIso: string,
  preferredDays: Weekday[],
  maxHorizonDays = 14
): Array<{ date: string; dayOfWeek: Weekday }> {
  const safeToday = isValidIsoDate(todayIso) ? todayIso : formatUtcDateIso(new Date());
  const safeExam = isValidIsoDate(examDateIso) ? examDateIso : addDaysIso(safeToday, 14);
  const safePreferred = sanitizePreferredDays(preferredDays);

  const rawDiff = daysBetweenIso(safeToday, safeExam);
  const spanDays = rawDiff <= 0 ? 7 : Math.min(maxHorizonDays, Math.max(1, rawDiff + 1));

  const dates: Array<{ date: string; dayOfWeek: Weekday }> = [];
  for (let offset = 0; offset < spanDays; offset++) {
    const candidate = addDaysIso(safeToday, offset);
    const dayOfWeek = getWeekdayLabel(candidate);
    if (safePreferred.includes(dayOfWeek)) {
      dates.push({ date: candidate, dayOfWeek });
    }
  }

  // Ensure at least 3 upcoming preferred study dates if exam is very soon or narrow window
  if (dates.length === 0) {
    for (let offset = 0; offset < 14 && dates.length < 3; offset++) {
      const candidate = addDaysIso(safeToday, offset);
      const dayOfWeek = getWeekdayLabel(candidate);
      if (safePreferred.includes(dayOfWeek)) {
        dates.push({ date: candidate, dayOfWeek });
      }
    }
  }

  return dates.slice(0, 14);
}

export function buildQuizPerformanceSignature(params: {
  quizzes: Array<{ id?: string; status: string; scorePercent: number }>;
  weakTopics: Array<{ topic: string; accuracy: number; attempts: number }>;
}): string {
  const completed = params.quizzes.filter((q) => q.status === 'completed');
  const avg =
    completed.length > 0
      ? Math.round(completed.reduce((sum, q) => sum + q.scorePercent, 0) / completed.length)
      : 0;
  const topicDigest = [...params.weakTopics]
    .sort((a, b) => a.topic.localeCompare(b.topic))
    .slice(0, 12)
    .map((t) => `${t.topic.toLowerCase().slice(0, 24)}:${t.accuracy >= 75 ? 'M' : 'W'}:${Math.round(t.accuracy / 5) * 5}`)
    .join('|');
  return `q=${completed.length};avg=${avg};t=${topicDigest}`.slice(0, 290);
}

export function detectAdaptationReasons(params: {
  plan: {
    tasks: PlannerTaskRecord[];
    lastQuizSignature: string;
    weakTopicsSnapshot: string[];
    masteredTopicsSnapshot: string[];
  };
  todayIso: string;
  currentSignature: string;
  currentWeakTopics: Array<{ topic: string; accuracy: number }>;
  currentMasteredTopics: Array<{ topic: string; accuracy: number }>;
  recentQuizzes: Array<{ status: string; scorePercent: number }>;
}): { needsAdaptation: boolean; reasons: string[]; missedTasks: PlannerTaskRecord[] } {
  const missedTasks = params.plan.tasks.filter(
    (t) => !t.completed && t.date < params.todayIso
  );

  const reasons: string[] = [];
  if (missedTasks.length > 0) {
    reasons.push(
      `${missedTasks.length} scheduled study ${missedTasks.length === 1 ? 'task was' : 'tasks were'} missed before today`
    );
  }

  if (params.plan.lastQuizSignature !== params.currentSignature) {
    const prevWeak = new Set(params.plan.weakTopicsSnapshot.map((s) => s.toLowerCase()));
    const improved = params.currentMasteredTopics.filter((m) =>
      prevWeak.has(m.topic.toLowerCase())
    );
    const newlyWeak = params.currentWeakTopics.filter(
      (w) => !prevWeak.has(w.topic.toLowerCase())
    );
    const latestCompleted = params.recentQuizzes.find((q) => q.status === 'completed');

    if (improved.length > 0) {
      reasons.push(
        `Previously weak ${improved.length === 1 ? 'topic' : 'topics'} improved (${improved.map((i) => i.topic).slice(0, 2).join(', ')})`
      );
    }
    if (newlyWeak.length > 0 || (latestCompleted && latestCompleted.scorePercent < 70)) {
      reasons.push(
        latestCompleted && latestCompleted.scorePercent < 70
          ? `Recent quiz score (${latestCompleted.scorePercent}%) requires stronger reinforcement`
          : `New weak topics identified (${newlyWeak.map((n) => n.topic).slice(0, 2).join(', ')})`
      );
    }
    if (reasons.length === 0) {
      reasons.push('Updated quiz analytics detected');
    }
  }

  return {
    needsAdaptation: reasons.length > 0,
    reasons,
    missedTasks,
  };
}

export function buildStudyPlannerPromptConfig(
  input: PlannerGenerationInput,
  targetDates: Array<{ date: string; dayOfWeek: Weekday }>
): { systemInstruction: string; contents: string } {
  const effectiveSubjects =
    input.subjects.length > 0
      ? input.subjects
      : input.documents.length > 0
        ? input.documents.map((d) => d.title)
        : ['Core Exam Preparation'];

  const daysUntilExam = Math.max(0, daysBetweenIso(input.todayIso, input.examDate));

  const systemInstruction = `You are Study Buddy's AI Academic Study Planner.
Create a realistic, motivating, personalized daily and weekly study schedule grounded in the student's preferences, quiz analytics, weak/mastered topics, and uploaded PDF materials (if any).

CRITICAL SCHEDULING RULES:
1. Schedule tasks ONLY on the allowed Target Study Dates provided in the prompt.
2. For each Target Study Date, the sum of durationMinutes across tasks on that date MUST NOT exceed dailyStudyMinutes (${input.dailyStudyMinutes} minutes), and should aim to use 75%-100% of available daily time without overloading the student.
3. Priority allocation:
   - HIGH priority: Weak topics (< 75% quiz accuracy), missed tasks rolled forward, and high-priority exam topics from uploaded PDFs. Schedule frequent revision, practice_quiz, and flashcards for these.
   - MEDIUM priority: Core subjects, unassessed PDF chapters, and student goals.
   - LOW priority: Previously mastered topics (>= 75% accuracy) — include brief spaced-repetition revision tasks (15-20 min) to keep mastery sharp without crowding out weak topics.
4. Vary activityType realistically across 'study', 'revision', 'practice_quiz', 'flashcards', and 'mock_review'.
5. Every task must specify a clear topic/chapter name, subject, durationMinutes (between 10 and 120), priority ('high' | 'medium' | 'low'), chapterRef (or 'General'), and a concise actionable study note.
6. If no PDFs are uploaded, rely cleanly on the student's manually entered subjects, studyGoals, and quiz metrics.
7. Provide 3-5 concrete, personalized AI recommendations referencing the student's actual weak topics, mastered topics, exam countdown, or uploaded PDFs, plus a 1-2 sentence adaptiveSummary explaining the schedule focus.`;

  const payload = {
    mode: input.mode,
    adaptationReason: input.reason,
    todayIso: input.todayIso,
    examDate: input.examDate,
    daysUntilExam,
    dailyStudyMinutes: input.dailyStudyMinutes,
    preferredDays: input.preferredDays,
    subjects: effectiveSubjects,
    studyGoals: input.studyGoals || 'Build consistent mastery before the target date.',
    targetStudyDates: targetDates,
    weakTopics: input.weakTopics.slice(0, 15),
    masteredTopics: input.masteredTopics.slice(0, 15),
    recentQuizzes: input.recentQuizzes.slice(0, 8),
    uploadedDocuments: input.documents.slice(0, 8).map((doc) => ({
      id: doc.id,
      title: doc.title,
      chapters: doc.chapters.slice(0, 12),
      importantTopics: doc.importantTopics.slice(0, 12),
    })),
    missedTasksToReschedule: input.missedTasks.slice(0, 12).map((t) => ({
      originalDate: t.date,
      topic: t.topic,
      subject: t.subject,
      activityType: t.activityType,
      durationMinutes: t.durationMinutes,
    })),
    completedTasksRecently: input.completedTasks.slice(-8).map((t) => ({
      date: t.date,
      topic: t.topic,
      activityType: t.activityType,
    })),
  };

  return {
    systemInstruction,
    contents: `Generate a personalized daily and weekly study schedule from this student context:\n\n${JSON.stringify(payload, null, 2)}`,
  };
}

export function normalizeGeneratedStudyPlan(params: {
  rawPlan: {
    planTitle?: unknown;
    adaptiveSummary?: unknown;
    aiRecommendations?: unknown;
    tasks?: unknown;
  };
  input: PlannerGenerationInput;
  targetDates: Array<{ date: string; dayOfWeek: Weekday }>;
}): {
  title: string;
  adaptiveSummary: string;
  aiRecommendations: string[];
  tasks: PlannerTaskRecord[];
} {
  const allowedDatesSet = new Set(params.targetDates.map((d) => d.date));
  const fallbackDate = params.targetDates[0]?.date ?? params.input.todayIso;
  const maxDaily = Math.max(15, Math.min(720, Math.round(params.input.dailyStudyMinutes || 60)));

  // Preserve completed tasks from today or recent 7 days so progress never disappears during adaptation
  const earliestKeep = addDaysIso(params.input.todayIso, -6);
  const preservedCompleted = params.input.completedTasks
    .filter((t) => t.completed && t.date >= earliestKeep)
    .slice(0, 20)
    .map((t) => ({
      ...t,
      completed: true,
    }));

  const usedMinutesByDate = new Map<string, number>();
  for (const t of preservedCompleted) {
    usedMinutesByDate.set(t.date, (usedMinutesByDate.get(t.date) ?? 0) + t.durationMinutes);
  }

  const docsByTitle = params.input.documents.map((d) => ({
    id: d.id,
    lower: d.title.toLowerCase(),
  }));

  function matchDocumentId(rawDocId: unknown, subject: string, topic: string): string {
    if (typeof rawDocId === 'string' && params.input.documents.some((d) => d.id === rawDocId)) {
      return rawDocId;
    }
    const haystack = `${subject} ${topic}`.toLowerCase();
    const match = docsByTitle.find(
      (d) => haystack.includes(d.lower) || d.lower.includes(subject.toLowerCase())
    );
    return match?.id ?? '';
  }

  const rawTasks = Array.isArray(params.rawPlan.tasks) ? params.rawPlan.tasks : [];
  const normalizedUpcoming: PlannerTaskRecord[] = [];
  const validActivities: PlannerActivityType[] = [
    'study',
    'revision',
    'practice_quiz',
    'flashcards',
    'mock_review',
  ];
  const validPriorities: PlannerPriority[] = ['high', 'medium', 'low'];

  for (let i = 0; i < rawTasks.length && preservedCompleted.length + normalizedUpcoming.length < 55; i++) {
    const item = rawTasks[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;

    const rawDate = typeof item.date === 'string' ? item.date.trim() : '';
    const assignedDate = allowedDatesSet.has(rawDate)
      ? rawDate
      : params.targetDates[i % params.targetDates.length]?.date ?? fallbackDate;

    const currentDayTotal = usedMinutesByDate.get(assignedDate) ?? 0;
    const remainingBudget = maxDaily - currentDayTotal;
    if (remainingBudget < 10) {
      // Try finding another allowed date with spare budget
      const alt = params.targetDates.find(
        (td) => maxDaily - (usedMinutesByDate.get(td.date) ?? 0) >= 15
      );
      if (!alt) continue;
      const altUsed = usedMinutesByDate.get(alt.date) ?? 0;
      const rawDuration = Number(item.durationMinutes) || 30;
      const clampedDuration = Math.max(10, Math.min(120, Math.min(maxDaily - altUsed, Math.round(rawDuration))));
      const subject = String(item.subject || params.input.subjects[0] || 'General Study').trim().slice(0, 100);
      const topic = String(item.topic || subject).trim().slice(0, 160);
      const activityType = validActivities.includes(item.activityType as PlannerActivityType)
        ? (item.activityType as PlannerActivityType)
        : 'study';
      const priority = validPriorities.includes(item.priority as PlannerPriority)
        ? (item.priority as PlannerPriority)
        : 'medium';

      usedMinutesByDate.set(alt.date, altUsed + clampedDuration);
      normalizedUpcoming.push({
        id: `task_${Date.now()}_${i}`,
        date: alt.date,
        dayOfWeek: alt.dayOfWeek,
        topic,
        subject,
        activityType,
        durationMinutes: clampedDuration,
        priority,
        completed: false,
        completedAt: '',
        documentId: matchDocumentId(item.documentId, subject, topic),
        chapterRef: String(item.chapterRef || '').trim().slice(0, 80),
        notes: String(item.notes || '').trim().slice(0, 300),
      });
      continue;
    }

    const rawDuration = Number(item.durationMinutes) || 30;
    const clampedDuration = Math.max(
      10,
      Math.min(120, Math.min(remainingBudget, Math.round(rawDuration)))
    );
    const subject = String(item.subject || params.input.subjects[0] || 'General Study')
      .trim()
      .slice(0, 100);
    const topic = String(item.topic || subject).trim().slice(0, 160);
    const activityType = validActivities.includes(item.activityType as PlannerActivityType)
      ? (item.activityType as PlannerActivityType)
      : 'study';
    const priority = validPriorities.includes(item.priority as PlannerPriority)
      ? (item.priority as PlannerPriority)
      : 'medium';

    usedMinutesByDate.set(assignedDate, currentDayTotal + clampedDuration);
    normalizedUpcoming.push({
      id: `task_${Date.now()}_${i}`,
      date: assignedDate,
      dayOfWeek: getWeekdayLabel(assignedDate),
      topic,
      subject,
      activityType,
      durationMinutes: clampedDuration,
      priority,
      completed: false,
      completedAt: '',
      documentId: matchDocumentId(item.documentId, subject, topic),
      chapterRef: String(item.chapterRef || '').trim().slice(0, 80),
      notes: String(item.notes || '').trim().slice(0, 300),
    });
  }

  const allTasks = [...preservedCompleted, ...normalizedUpcoming]
    .sort((a, b) => a.date.localeCompare(b.date) || (a.completed === b.completed ? 0 : a.completed ? -1 : 1))
    .slice(0, 60);

  const recommendations = Array.isArray(params.rawPlan.aiRecommendations)
    ? params.rawPlan.aiRecommendations
        .map((r) => String(r || '').trim().slice(0, 280))
        .filter(Boolean)
        .slice(0, 8)
    : [];

  const title =
    String(params.rawPlan.planTitle || '').trim().slice(0, 180) ||
    `Personalized Study Plan (${params.input.examDate})`;

  const adaptiveSummary =
    String(params.rawPlan.adaptiveSummary || '').trim().slice(0, 1400) ||
    (params.input.reason || 'Schedule tailored to your exam deadline, weak topics, and daily budget.');

  return {
    title,
    adaptiveSummary,
    aiRecommendations: recommendations,
    tasks: allTasks,
  };
}
