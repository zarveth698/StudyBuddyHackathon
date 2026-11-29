import type {
  StudyDocument,
  StudyPlan,
  StudyPlanTask,
  StudyQuiz,
  UserProfile,
  Weekday,
} from '../types.ts';

export const ALL_WEEKDAYS: readonly Weekday[] = [
  'Mon',
  'Tue',
  'Wed',
  'Thu',
  'Fri',
  'Sat',
  'Sun',
] as const;

export function getLocalTodayIso(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysLocalIso(dateIso: string, days: number): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return getLocalTodayIso(dt);
}

export function getWeekdayFromIso(dateIso: string): Weekday {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const map: Weekday[] = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  return map[dt.getDay()];
}

export function getMondayOfWeekIso(dateIso: string): string {
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  const day = dt.getDay(); // 0=Sun, 1=Mon
  const diffToMon = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMon);
  return getLocalTodayIso(dt);
}

export function daysUntilIso(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

export function formatReadableDate(dateIso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return dateIso;
  const [y, m, d] = dateIso.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatMinutesLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hrs = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins === 0 ? `${hrs}h` : `${hrs}h ${mins}m`;
}

export function buildClientQuizSignature(
  quizzes: StudyQuiz[],
  profile: UserProfile | null
): string {
  const completed = quizzes.filter((q) => q.status === 'completed');
  const avg =
    completed.length > 0
      ? Math.round(completed.reduce((sum, q) => sum + q.scorePercent, 0) / completed.length)
      : 0;
  const weakTopics = profile?.weakTopics ?? [];
  const topicDigest = [...weakTopics]
    .sort((a, b) => a.topic.localeCompare(b.topic))
    .slice(0, 12)
    .map(
      (t) =>
        `${t.topic.toLowerCase().slice(0, 24)}:${t.accuracy >= 75 ? 'M' : 'W'}:${Math.round(t.accuracy / 5) * 5}`
    )
    .join('|');
  return `q=${completed.length};avg=${avg};t=${topicDigest}`.slice(0, 290);
}

export function evaluatePlanAdaptationNeed(params: {
  plan: StudyPlan;
  todayIso: string;
  quizzes: StudyQuiz[];
  profile: UserProfile | null;
}): { needsAdaptation: boolean; reasons: string[]; missedTasks: StudyPlanTask[] } {
  const missedTasks = params.plan.tasks.filter(
    (t) => !t.completed && t.date < params.todayIso
  );
  const currentSig = buildClientQuizSignature(params.quizzes, params.profile);
  const reasons: string[] = [];

  if (missedTasks.length > 0) {
    reasons.push(
      `${missedTasks.length} missed ${missedTasks.length === 1 ? 'task' : 'tasks'} from earlier days`
    );
  }

  if (params.plan.lastQuizSignature !== currentSig) {
    const prevWeak = new Set(params.plan.weakTopicsSnapshot.map((s) => s.toLowerCase()));
    const allTopics = params.profile?.weakTopics ?? [];
    const improved = allTopics.filter(
      (t) => t.accuracy >= 75 && prevWeak.has(t.topic.toLowerCase())
    );
    const newlyWeak = allTopics.filter(
      (t) => t.accuracy < 75 && !prevWeak.has(t.topic.toLowerCase())
    );
    const latestCompleted = params.quizzes.find((q) => q.status === 'completed');

    if (improved.length > 0) {
      reasons.push(
        `Mastery improved on ${improved.map((t) => t.topic).slice(0, 2).join(', ')}`
      );
    }
    if (newlyWeak.length > 0 || (latestCompleted && latestCompleted.scorePercent < 70)) {
      reasons.push(
        latestCompleted && latestCompleted.scorePercent < 70
          ? `Recent quiz (${latestCompleted.scorePercent}%) signaled topics needing extra review`
          : `New weak ${newlyWeak.length === 1 ? 'topic' : 'topics'} detected`
      );
    }
    if (reasons.length === 0) {
      reasons.push('Recent quiz performance updated');
    }
  }

  return {
    needsAdaptation: reasons.length > 0,
    reasons,
    missedTasks,
  };
}

export function buildPlannerApiPayload(params: {
  examDate: string;
  subjects: string[];
  dailyStudyMinutes: number;
  preferredDays: Weekday[];
  studyGoals: string;
  todayIso: string;
  mode: 'generate' | 'adapt';
  reason: string;
  profile: UserProfile | null;
  quizzes: StudyQuiz[];
  documents: StudyDocument[];
  existingTasks?: StudyPlanTask[];
}) {
  const allTopicMetrics = params.profile?.weakTopics ?? [];
  const weakTopics = allTopicMetrics.filter((t) => t.accuracy < 75);
  const masteredTopics = allTopicMetrics.filter((t) => t.accuracy >= 75);
  const existingTasks = params.existingTasks ?? [];

  return {
    examDate: params.examDate,
    subjects: params.subjects,
    dailyStudyMinutes: params.dailyStudyMinutes,
    preferredDays: params.preferredDays,
    studyGoals: params.studyGoals,
    todayIso: params.todayIso,
    mode: params.mode,
    reason: params.reason,
    weakTopics,
    masteredTopics,
    recentQuizzes: params.quizzes
      .filter((q) => q.status === 'completed')
      .slice(0, 8)
      .map((q) => ({
        documentTitle: q.documentTitle,
        effectiveDifficulty: q.effectiveDifficulty,
        scorePercent: q.scorePercent,
        weakTopicsDetected: q.weakTopicsDetected,
        status: q.status,
      })),
    documents: params.documents
      .filter((d) => d.processingStatus === 'ready')
      .slice(0, 8)
      .map((d) => ({
        id: d.id,
        title: d.title,
        chapters: d.chapters.slice(0, 10).map((c) => ({
          title: c.title,
          startPage: c.startPage,
          endPage: c.endPage,
        })),
        importantTopics: d.importantTopics.slice(0, 10).map((t) => ({
          title: t.title,
          chapter: t.chapter,
          examPriority: t.examPriority,
        })),
      })),
    completedTasks: existingTasks.filter((t) => t.completed),
    missedTasks: existingTasks.filter((t) => !t.completed && t.date < params.todayIso),
  };
}
