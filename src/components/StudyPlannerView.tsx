import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Calendar as CalendarIcon,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Edit3,
  ListChecks,
  Loader2,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  createStudyPlanRecord,
  updateStudyPlanSchedule,
  updateStudyPlanTasks,
} from '../services/firestoreSync.ts';
import { requestPersonalizedStudyPlan } from '../services/studyApi.ts';
import {
  addDaysLocalIso,
  ALL_WEEKDAYS,
  buildClientQuizSignature,
  buildPlannerApiPayload,
  daysUntilIso,
  evaluatePlanAdaptationNeed,
  formatMinutesLabel,
  formatReadableDate,
  getLocalTodayIso,
  getMondayOfWeekIso,
  getWeekdayFromIso,
} from '../services/studyPlannerHelpers.ts';
import type {
  PlannerActivityType,
  PlannerPriority,
  StudyDocument,
  StudyPlan,
  StudyPlanTask,
  StudyQuiz,
  StudyStudioTab,
  UserProfile,
  Weekday,
} from '../types.ts';

interface StudyPlannerViewProps {
  uid: string;
  profile: UserProfile | null;
  documents: StudyDocument[];
  quizzes: StudyQuiz[];
  activePlan: StudyPlan | null;
  onOpenDocument: (docId: string, initialTab?: StudyStudioTab) => void;
}

type PlannerSubView = 'daily' | 'weekly' | 'calendar';

const ACTIVITY_LABELS: Record<PlannerActivityType, string> = {
  study: 'Study Session',
  revision: 'Revision',
  practice_quiz: 'Practice Quiz',
  flashcards: 'Flashcards',
  mock_review: 'Mock Review',
};

const PRIORITY_LABELS: Record<PlannerPriority, string> = {
  high: 'High Priority',
  medium: 'Medium Priority',
  low: 'Maintenance',
};

export function StudyPlannerView({
  uid,
  profile,
  documents,
  quizzes,
  activePlan,
  onOpenDocument,
}: StudyPlannerViewProps) {
  const todayIso = getLocalTodayIso();
  const defaultExamDate = addDaysLocalIso(todayIso, 14);

  // View state
  const [subView, setSubView] = useState<PlannerSubView>('daily');
  const [selectedDate, setSelectedDate] = useState<string>(todayIso);
  const [weekStartIso, setWeekStartIso] = useState<string>(() => getMondayOfWeekIso(todayIso));
  const [calendarMonth, setCalendarMonth] = useState<{ year: number; month: number }>(() => {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  });

  // Preferences form state
  const [showPreferences, setShowPreferences] = useState<boolean>(!activePlan);
  const [examDate, setExamDate] = useState<string>(activePlan?.examDate || defaultExamDate);
  const [subjects, setSubjects] = useState<string[]>(activePlan?.subjects ?? []);
  const [subjectInput, setSubjectInput] = useState('');
  const [timeUnit, setTimeUnit] = useState<'minutes' | 'hours'>('minutes');
  const [dailyStudyMinutes, setDailyStudyMinutes] = useState<number>(
    activePlan?.dailyStudyMinutes ?? 90
  );
  const [preferredDays, setPreferredDays] = useState<Weekday[]>(
    activePlan?.preferredDays?.length
      ? activePlan.preferredDays
      : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
  );
  const [studyGoals, setStudyGoals] = useState<string>(activePlan?.studyGoals ?? '');

  // Async state
  const [generating, setGenerating] = useState(false);
  const [adapting, setAdapting] = useState(false);
  const [savingTask, setSavingTask] = useState(false);
  const [plannerError, setPlannerError] = useState<string | null>(null);
  const [dismissedAutoAdaptKey, setDismissedAutoAdaptKey] = useState<string | null>(null);

  // Task editor / creator modal state
  const [editingTask, setEditingTask] = useState<StudyPlanTask | null>(null);
  const [isCreatingTask, setIsCreatingTask] = useState(false);

  const autoAdaptInFlightRef = useRef(false);

  // Sync form defaults when activePlan loads from Firestore
  useEffect(() => {
    if (!activePlan) return;
    setExamDate(activePlan.examDate || defaultExamDate);
    setSubjects(activePlan.subjects ?? []);
    setDailyStudyMinutes(activePlan.dailyStudyMinutes ?? 90);
    setPreferredDays(
      activePlan.preferredDays?.length
        ? activePlan.preferredDays
        : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri']
    );
    setStudyGoals(activePlan.studyGoals ?? '');
  }, [activePlan?.id, activePlan?.examDate, activePlan?.dailyStudyMinutes, activePlan?.studyGoals]);

  // Suggestions derived from uploaded PDFs and weak topics
  const suggestedTopics = useMemo(() => {
    const items: string[] = [];
    for (const wt of profile?.weakTopics ?? []) {
      if (wt.topic && !items.includes(wt.topic)) items.push(wt.topic);
    }
    for (const doc of documents) {
      if (doc.title && !items.includes(doc.title)) items.push(doc.title);
      for (const ch of doc.chapters.slice(0, 3)) {
        if (ch.title && !items.includes(ch.title)) items.push(ch.title);
      }
    }
    return items.filter((s) => !subjects.includes(s)).slice(0, 10);
  }, [profile?.weakTopics, documents, subjects]);

  const weakTopics = useMemo(
    () => (profile?.weakTopics ?? []).filter((t) => t.accuracy < 75),
    [profile?.weakTopics]
  );
  const masteredTopics = useMemo(
    () => (profile?.weakTopics ?? []).filter((t) => t.accuracy >= 75),
    [profile?.weakTopics]
  );
  const completedQuizCount = useMemo(
    () => quizzes.filter((q) => q.status === 'completed').length,
    [quizzes]
  );

  // Detect automatic adaptation triggers: missed tasks, quiz drops, weak-topic improvements
  const adaptationEvaluation = useMemo(() => {
    if (!activePlan) {
      return { needsAdaptation: false, reasons: [], missedTasks: [] as StudyPlanTask[] };
    }
    return evaluatePlanAdaptationNeed({
      plan: activePlan,
      todayIso,
      quizzes,
      profile,
    });
  }, [activePlan, todayIso, quizzes, profile]);

  const adaptationKey = useMemo(() => {
    if (!activePlan || !adaptationEvaluation.needsAdaptation) return null;
    return `${activePlan.id}::${adaptationEvaluation.reasons.join('|')}::${adaptationEvaluation.missedTasks.length}`;
  }, [activePlan, adaptationEvaluation]);

  async function runPlanGeneration(mode: 'generate' | 'adapt', reason: string) {
    const effectiveSubjects =
      subjects.length > 0
        ? subjects
        : activePlan?.subjects?.length
          ? activePlan.subjects
          : documents.filter((d) => d.processingStatus === 'ready').map((d) => d.title);

    if (effectiveSubjects.length === 0 && documents.length === 0) {
      setPlannerError('Add at least one subject or topic (or upload a study PDF) to generate your schedule.');
      return;
    }

    if (mode === 'adapt') {
      setAdapting(true);
    } else {
      setGenerating(true);
    }
    setPlannerError(null);

    try {
      const payload = buildPlannerApiPayload({
        examDate: examDate || defaultExamDate,
        subjects: effectiveSubjects,
        dailyStudyMinutes,
        preferredDays,
        studyGoals,
        todayIso,
        mode,
        reason,
        profile,
        quizzes,
        documents,
        existingTasks: activePlan?.tasks ?? [],
      });

      const generated = await requestPersonalizedStudyPlan(payload);
      const currentSig = buildClientQuizSignature(quizzes, profile);
      const nowIso = new Date().toISOString();

      if (activePlan) {
        await updateStudyPlanSchedule({
          uid,
          planId: activePlan.id,
          title: generated.title,
          examDate: payload.examDate,
          subjects: effectiveSubjects,
          dailyStudyMinutes: payload.dailyStudyMinutes,
          preferredDays: payload.preferredDays,
          studyGoals: payload.studyGoals,
          aiRecommendations: generated.aiRecommendations,
          adaptiveSummary: generated.adaptiveSummary,
          masteredTopicsSnapshot: masteredTopics.map((m) => m.topic),
          weakTopicsSnapshot: weakTopics.map((w) => w.topic),
          tasks: generated.tasks,
          lastQuizCount: completedQuizCount,
          lastQuizSignature: currentSig,
          lastAdaptedAt: nowIso,
        });
      } else {
        const planId = `plan_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        await createStudyPlanRecord({
          uid,
          planId,
          title: generated.title,
          examDate: payload.examDate,
          subjects: effectiveSubjects,
          dailyStudyMinutes: payload.dailyStudyMinutes,
          preferredDays: payload.preferredDays,
          studyGoals: payload.studyGoals,
          aiRecommendations: generated.aiRecommendations,
          adaptiveSummary: generated.adaptiveSummary,
          masteredTopicsSnapshot: masteredTopics.map((m) => m.topic),
          weakTopicsSnapshot: weakTopics.map((w) => w.topic),
          tasks: generated.tasks,
          lastQuizCount: completedQuizCount,
          lastQuizSignature: currentSig,
          lastAdaptedAt: nowIso,
        });
      }
      setShowPreferences(false);
    } catch (err) {
      setPlannerError(
        err instanceof Error ? err.message : 'Unable to generate your study plan right now.'
      );
      if (adaptationKey) {
        setDismissedAutoAdaptKey(adaptationKey);
      }
    } finally {
      setGenerating(false);
      setAdapting(false);
      autoAdaptInFlightRef.current = false;
    }
  }

  // Automatic adaptive re-planning when quiz performance shifts or scheduled tasks were missed
  useEffect(() => {
    if (
      !activePlan ||
      !adaptationEvaluation.needsAdaptation ||
      !adaptationKey ||
      dismissedAutoAdaptKey === adaptationKey ||
      autoAdaptInFlightRef.current ||
      generating ||
      adapting
    ) {
      return;
    }

    autoAdaptInFlightRef.current = true;
    void runPlanGeneration('adapt', adaptationEvaluation.reasons.join('; '));
  }, [activePlan, adaptationEvaluation, adaptationKey, dismissedAutoAdaptKey, generating, adapting]);

  function handleAddSubject(raw?: string) {
    const clean = (raw ?? subjectInput).trim().slice(0, 100);
    if (!clean) return;
    if (!subjects.includes(clean) && subjects.length < 20) {
      setSubjects((prev) => [...prev, clean]);
    }
    if (!raw) setSubjectInput('');
  }

  function handleRemoveSubject(item: string) {
    setSubjects((prev) => prev.filter((s) => s !== item));
  }

  function togglePreferredDay(day: Weekday) {
    setPreferredDays((prev) => {
      if (prev.includes(day)) {
        return prev.length > 1 ? prev.filter((d) => d !== day) : prev;
      }
      const next = [...prev, day];
      return ALL_WEEKDAYS.filter((d) => next.includes(d));
    });
  }

  async function handleToggleTaskComplete(taskId: string) {
    if (!activePlan) return;
    setSavingTask(true);
    setPlannerError(null);
    try {
      const nowIso = new Date().toISOString();
      const updated = activePlan.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              completed: !t.completed,
              completedAt: !t.completed ? nowIso : '',
            }
          : t
      );
      await updateStudyPlanTasks(uid, activePlan.id, updated);
    } catch (err) {
      setPlannerError(err instanceof Error ? err.message : 'Failed to update task status.');
    } finally {
      setSavingTask(false);
    }
  }

  async function handleRescheduleTask(taskId: string, newDate: string) {
    if (!activePlan || !/^\d{4}-\d{2}-\d{2}$/.test(newDate)) return;
    setSavingTask(true);
    setPlannerError(null);
    try {
      const updated = activePlan.tasks
        .map((t) =>
          t.id === taskId
            ? { ...t, date: newDate, dayOfWeek: getWeekdayFromIso(newDate) }
            : t
        )
        .sort((a, b) => a.date.localeCompare(b.date));
      await updateStudyPlanTasks(uid, activePlan.id, updated);
    } catch (err) {
      setPlannerError(err instanceof Error ? err.message : 'Failed to reschedule task.');
    } finally {
      setSavingTask(false);
    }
  }

  async function handleDeleteTask(taskId: string) {
    if (!activePlan) return;
    setSavingTask(true);
    setPlannerError(null);
    try {
      const updated = activePlan.tasks.filter((t) => t.id !== taskId);
      await updateStudyPlanTasks(uid, activePlan.id, updated);
    } catch (err) {
      setPlannerError(err instanceof Error ? err.message : 'Failed to delete task.');
    } finally {
      setSavingTask(false);
    }
  }

  async function handleSaveEditedTask(taskToSave: StudyPlanTask) {
    if (!activePlan) return;
    setSavingTask(true);
    setPlannerError(null);
    try {
      const normalized: StudyPlanTask = {
        ...taskToSave,
        dayOfWeek: getWeekdayFromIso(taskToSave.date),
        topic: taskToSave.topic.trim() || 'Study Session',
        subject: taskToSave.subject.trim() || 'General',
        durationMinutes: Math.max(5, Math.min(240, Math.round(taskToSave.durationMinutes || 30))),
      };
      const exists = activePlan.tasks.some((t) => t.id === normalized.id);
      const updated = exists
        ? activePlan.tasks.map((t) => (t.id === normalized.id ? normalized : t))
        : [...activePlan.tasks, normalized];
      updated.sort((a, b) => a.date.localeCompare(b.date));
      await updateStudyPlanTasks(uid, activePlan.id, updated.slice(0, 60));
      setEditingTask(null);
      setIsCreatingTask(false);
    } catch (err) {
      setPlannerError(err instanceof Error ? err.message : 'Failed to save task changes.');
    } finally {
      setSavingTask(false);
    }
  }

  function openNewTaskModal(forDate = selectedDate) {
    setIsCreatingTask(true);
    setEditingTask({
      id: `task_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      date: forDate,
      dayOfWeek: getWeekdayFromIso(forDate),
      topic: '',
      subject: subjects[0] || documents[0]?.title || 'General Study',
      activityType: 'study',
      durationMinutes: 30,
      priority: 'medium',
      completed: false,
      completedAt: '',
      documentId: '',
      chapterRef: '',
      notes: '',
    });
  }

  // Derived schedules & stats
  const tasksByDate = useMemo(() => {
    const map = new Map<string, StudyPlanTask[]>();
    for (const task of activePlan?.tasks ?? []) {
      const arr = map.get(task.date) ?? [];
      arr.push(task);
      map.set(task.date, arr);
    }
    return map;
  }, [activePlan?.tasks]);

  const selectedDateTasks = useMemo(
    () => tasksByDate.get(selectedDate) ?? [],
    [tasksByDate, selectedDate]
  );

  const todayTasks = useMemo(() => tasksByDate.get(todayIso) ?? [], [tasksByDate, todayIso]);

  const todayStats = useMemo(() => {
    const totalCount = todayTasks.length;
    const completedCount = todayTasks.filter((t) => t.completed).length;
    const totalMinutes = todayTasks.reduce((sum, t) => sum + t.durationMinutes, 0);
    const completedMinutes = todayTasks
      .filter((t) => t.completed)
      .reduce((sum, t) => sum + t.durationMinutes, 0);
    const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
    return { totalCount, completedCount, totalMinutes, completedMinutes, percent };
  }, [todayTasks]);

  const weekDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => {
      const dateIso = addDaysLocalIso(weekStartIso, i);
      const dayTasks = tasksByDate.get(dateIso) ?? [];
      const plannedMinutes = dayTasks.reduce((s, t) => s + t.durationMinutes, 0);
      const completedMinutes = dayTasks
        .filter((t) => t.completed)
        .reduce((s, t) => s + t.durationMinutes, 0);
      const completedCount = dayTasks.filter((t) => t.completed).length;
      return {
        dateIso,
        dayOfWeek: getWeekdayFromIso(dateIso),
        tasks: dayTasks,
        plannedMinutes,
        completedMinutes,
        completedCount,
      };
    });
  }, [weekStartIso, tasksByDate]);

  const weeklyStats = useMemo(() => {
    const allWeekTasks = weekDays.flatMap((d) => d.tasks);
    const totalCount = allWeekTasks.length;
    const completedCount = allWeekTasks.filter((t) => t.completed).length;
    const totalMinutes = allWeekTasks.reduce((s, t) => s + t.durationMinutes, 0);
    const completedMinutes = allWeekTasks
      .filter((t) => t.completed)
      .reduce((s, t) => s + t.durationMinutes, 0);
    const percent = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
    const maxDayMinutes = Math.max(
      activePlan?.dailyStudyMinutes ?? 60,
      ...weekDays.map((d) => d.plannedMinutes)
    );
    return { totalCount, completedCount, totalMinutes, completedMinutes, percent, maxDayMinutes };
  }, [weekDays, activePlan?.dailyStudyMinutes]);

  const calendarCells = useMemo(() => {
    const firstOfMonth = new Date(calendarMonth.year, calendarMonth.month, 1);
    const firstWeekdayMonStart = (firstOfMonth.getDay() + 6) % 7; // 0 = Mon .. 6 = Sun
    const daysInMonth = new Date(calendarMonth.year, calendarMonth.month + 1, 0).getDate();
    const cells: Array<{ dateIso: string; dayNum: number } | null> = [];
    for (let i = 0; i < firstWeekdayMonStart; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const dt = new Date(calendarMonth.year, calendarMonth.month, d);
      cells.push({
        dateIso: getLocalTodayIso(dt),
        dayNum: d,
      });
    }
    return cells;
  }, [calendarMonth]);

  const monthTitle = useMemo(() => {
    return new Date(calendarMonth.year, calendarMonth.month, 1).toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
    });
  }, [calendarMonth]);

  const daysRemaining = activePlan
    ? Math.max(0, daysUntilIso(todayIso, activePlan.examDate))
    : Math.max(0, daysUntilIso(todayIso, examDate));

  function renderTaskRow(task: StudyPlanTask) {
    const isOverdue = !task.completed && task.date < todayIso;
    const linkedDoc = task.documentId
      ? documents.find((d) => d.id === task.documentId)
      : undefined;

    return (
      <div
        key={task.id}
        className={`rounded-xl border p-4 transition-all duration-150 ${
          task.completed
            ? 'bg-[#1B1B1B] border-[#303030] opacity-80'
            : isOverdue
              ? 'bg-[#242424] border-rose-500/40'
              : 'bg-[#242424] border-[#383838] hover:border-[#FF9800]/50'
        }`}
      >
        <div className="flex items-start gap-3">
          <button
            type="button"
            disabled={savingTask}
            onClick={() => handleToggleTaskComplete(task.id)}
            aria-label={task.completed ? `Mark "${task.topic}" incomplete` : `Mark "${task.topic}" completed`}
            className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
              task.completed
                ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                : 'bg-[#121212] border-[#525252] hover:border-[#FF9800] text-transparent'
            }`}
          >
            <Check className="w-3.5 h-3.5" />
          </button>

          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4
                className={`text-sm font-semibold ${
                  task.completed ? 'line-through text-[#8E959E]' : 'text-[#F5F5F5]'
                }`}
              >
                {task.topic}
              </h4>
              <div className="flex items-center gap-2 text-xs font-mono tabular-nums">
                <span className="text-[#AEB4BC]">{task.durationMinutes} min</span>
                <span aria-hidden="true" className="text-[#525252]">·</span>
                <span
                  className={
                    task.priority === 'high'
                      ? 'text-[#FFC107] font-semibold'
                      : task.priority === 'medium'
                        ? 'text-[#8AB4F8]'
                        : 'text-emerald-400'
                  }
                >
                  {PRIORITY_LABELS[task.priority]}
                </span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-[#AEB4BC]">
              <span>{task.subject}</span>
              <span aria-hidden="true">·</span>
              <span>{ACTIVITY_LABELS[task.activityType]}</span>
              {task.chapterRef && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{task.chapterRef}</span>
                </>
              )}
              {isOverdue && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-rose-400 font-medium">Overdue</span>
                </>
              )}
            </div>

            {task.notes && (
              <p className="text-xs text-[#AEB4BC] leading-relaxed">{task.notes}</p>
            )}

            <div className="pt-1 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                {linkedDoc && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenDocument(
                        linkedDoc.id,
                        task.activityType === 'practice_quiz'
                          ? 'quiz'
                          : task.activityType === 'flashcards'
                            ? 'flashcards'
                            : 'overview'
                      )
                    }
                    className="inline-flex items-center gap-1 text-[#8AB4F8] hover:text-[#A8C7FA] font-medium hover:underline transition-colors whitespace-nowrap"
                  >
                    Open {linkedDoc.title}
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1">
                {!task.completed && (
                  <button
                    type="button"
                    disabled={savingTask}
                    onClick={() => handleRescheduleTask(task.id, addDaysLocalIso(task.date, 1))}
                    title="Move task to next day"
                    className="px-2 py-1 text-[11px] font-medium text-[#AEB4BC] hover:text-[#F5F5F5] hover:bg-[#303030] rounded transition-colors whitespace-nowrap"
                  >
                    +1 Day
                  </button>
                )}
                <button
                  type="button"
                  disabled={savingTask}
                  onClick={() => {
                    setIsCreatingTask(false);
                    setEditingTask(task);
                  }}
                  aria-label={`Edit ${task.topic}`}
                  className="p-1.5 text-[#AEB4BC] hover:text-[#8AB4F8] hover:bg-[#303030] rounded transition-colors"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={savingTask}
                  onClick={() => handleDeleteTask(task.id)}
                  aria-label={`Delete ${task.topic}`}
                  className="p-1.5 text-[#AEB4BC] hover:text-rose-400 hover:bg-[#303030] rounded transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="max-w-6xl mx-auto p-6 lg:p-8 space-y-6"
    >
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight font-display">
            <span className="text-brand-gradient">Personalized AI Study Planner</span>
          </h1>
          <div className="text-sm text-[#AEB4BC] mt-1 flex flex-wrap items-center gap-2">
            {activePlan ? (
              <span className="font-mono tabular-nums flex flex-wrap items-center gap-2">
                <span>Target: {formatReadableDate(activePlan.examDate)}</span>
                <span aria-hidden="true">·</span>
                <span>{daysRemaining} days left</span>
                <span aria-hidden="true">·</span>
                <span>{formatMinutesLabel(activePlan.dailyStudyMinutes)}/day</span>
                <span aria-hidden="true">·</span>
                <span>
                  Today {todayStats.completedCount}/{todayStats.totalCount} done
                </span>
              </span>
            ) : (
              <span className="font-body">
                Build an adaptive daily &amp; weekly study schedule synced with your quizzes and goals
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowPreferences((v) => !v)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#F5F5F5] bg-[#242424] border border-[#383838] hover:border-[#8AB4F8]/50 rounded-lg transition-colors whitespace-nowrap"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#8AB4F8]" />
            {showPreferences ? 'Hide Preferences' : 'Study Preferences'}
          </button>

          {activePlan && (
            <button
              type="button"
              disabled={generating || adapting}
              onClick={() => runPlanGeneration('adapt', 'Student requested schedule regeneration')}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 disabled:opacity-60 rounded-lg transition-all whitespace-nowrap shadow-sm"
            >
              {generating || adapting ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <RefreshCw className="w-3.5 h-3.5" />
              )}
              {adapting ? 'Adapting...' : 'Regenerate Plan'}
            </button>
          )}
        </div>
      </div>

      {/* Error Banner */}
      {plannerError && (
        <div className="p-3.5 rounded-xl border border-rose-500/40 bg-rose-500/10 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{plannerError}</span>
          </div>
          <button
            type="button"
            onClick={() => runPlanGeneration(activePlan ? 'adapt' : 'generate', 'Retry after error')}
            className="px-3 py-1.5 text-xs font-semibold rounded-md bg-rose-600 text-white hover:bg-rose-500 transition-colors whitespace-nowrap"
          >
            Try Again
          </button>
        </div>
      )}

      {/* Adaptive AI Summary Banner */}
      {activePlan && (adapting || activePlan.adaptiveSummary) && (
        <div className="bg-[#242424] border border-[#FF9800]/35 rounded-xl p-4 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3 min-w-0">
            {adapting ? (
              <Loader2 className="w-4 h-4 text-[#FF9800] animate-spin mt-0.5 shrink-0" />
            ) : (
              <Sparkles className="w-4 h-4 text-[#FFC107] mt-0.5 shrink-0" />
            )}
            <div className="min-w-0 space-y-0.5">
              <div className="text-xs font-semibold font-secondary text-[#FFC107]">
                {adapting
                  ? 'Adapting future schedule based on your latest study activity...'
                  : 'Adaptive Schedule Active'}
              </div>
              <p className="text-xs font-body text-[#AEB4BC] leading-relaxed">
                {activePlan.adaptiveSummary}
              </p>
            </div>
          </div>
          {activePlan.lastAdaptedAt && !adapting && (
            <span className="text-[11px] font-mono tabular-nums text-[#8E959E] whitespace-nowrap shrink-0">
              Synced {new Date(activePlan.lastAdaptedAt).toLocaleDateString()}
            </span>
          )}
        </div>
      )}

      {/* Student Preferences Panel */}
      {showPreferences && (
        <section className="bg-[#242424] border border-[#383838] rounded-xl p-5 lg:p-6 space-y-5">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-[#F5F5F5] font-display">
                Study Preferences &amp; Goals
              </h2>
              <p className="text-xs text-[#AEB4BC] mt-0.5">
                Works with your uploaded PDFs and quiz analytics, or directly from your manually entered subjects.
              </p>
            </div>
            {activePlan && (
              <button
                type="button"
                onClick={() => setShowPreferences(false)}
                aria-label="Close preferences"
                className="p-1.5 text-[#AEB4BC] hover:text-[#F5F5F5] rounded-lg hover:bg-[#303030]"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {/* Exam Date */}
            <div className="space-y-1.5">
              <label htmlFor="planner-exam-date" className="block text-xs font-medium text-[#F5F5F5]">
                Exam or Target Completion Date
              </label>
              <input
                id="planner-exam-date"
                type="date"
                value={examDate}
                min={todayIso}
                onChange={(e) => setExamDate(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#181818] border border-[#383838] rounded-lg text-[#F5F5F5] focus:outline-none focus:border-[#8AB4F8]"
              />
            </div>

            {/* Daily Study Time */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="planner-daily-time" className="text-xs font-medium text-[#F5F5F5]">
                  Daily Available Study Time
                </label>
                <div className="inline-flex bg-[#181818] border border-[#383838] rounded-md p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setTimeUnit('minutes')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      timeUnit === 'minutes'
                        ? 'bg-[#2E2E2E] text-[#FFC107] font-medium'
                        : 'text-[#AEB4BC]'
                    }`}
                  >
                    Minutes
                  </button>
                  <button
                    type="button"
                    onClick={() => setTimeUnit('hours')}
                    className={`px-2 py-0.5 rounded transition-colors ${
                      timeUnit === 'hours'
                        ? 'bg-[#2E2E2E] text-[#FFC107] font-medium'
                        : 'text-[#AEB4BC]'
                    }`}
                  >
                    Hours
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="planner-daily-time"
                  type="number"
                  min={timeUnit === 'hours' ? 0.5 : 15}
                  max={timeUnit === 'hours' ? 12 : 720}
                  step={timeUnit === 'hours' ? 0.5 : 15}
                  value={
                    timeUnit === 'hours'
                      ? Number((dailyStudyMinutes / 60).toFixed(1))
                      : dailyStudyMinutes
                  }
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (!Number.isFinite(val)) return;
                    const mins = timeUnit === 'hours' ? Math.round(val * 60) : Math.round(val);
                    setDailyStudyMinutes(Math.max(15, Math.min(720, mins)));
                  }}
                  className="w-28 px-3 py-2 text-sm font-mono tabular-nums bg-[#181818] border border-[#383838] rounded-lg text-[#F5F5F5] focus:outline-none focus:border-[#8AB4F8]"
                />
                <div className="flex items-center gap-1.5 flex-wrap">
                  {[45, 60, 90, 120].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setDailyStudyMinutes(preset)}
                      className={`px-2.5 py-1.5 text-xs font-mono tabular-nums rounded-md border transition-colors ${
                        dailyStudyMinutes === preset
                          ? 'bg-[#FF9800]/15 border-[#FF9800]/50 text-[#FFC107]'
                          : 'bg-[#181818] border-[#383838] text-[#AEB4BC] hover:text-[#F5F5F5]'
                      }`}
                    >
                      {preset < 60 ? `${preset}m` : `${preset / 60}h`}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Preferred Study Days */}
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[#F5F5F5]">
                Preferred Study Days
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {ALL_WEEKDAYS.map((day) => {
                  const selected = preferredDays.includes(day);
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => togglePreferredDay(day)}
                      className={`px-2.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                        selected
                          ? 'bg-[#FF9800]/15 border-[#FF9800]/50 text-[#FFC107]'
                          : 'bg-[#181818] border-[#383838] text-[#AEB4BC] hover:text-[#F5F5F5]'
                      }`}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Subjects & Topics */}
          <div className="space-y-2.5">
            <label htmlFor="planner-subject-input" className="block text-xs font-medium text-[#F5F5F5]">
              Subjects or Topics to Study
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="planner-subject-input"
                type="text"
                value={subjectInput}
                onChange={(e) => setSubjectInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddSubject();
                  }
                }}
                placeholder="e.g., Database Normalization, Computer Networks, Operating Systems"
                className="flex-1 px-3 py-2 text-sm bg-[#181818] border border-[#383838] rounded-lg text-[#F5F5F5] placeholder:text-[#8E959E] focus:outline-none focus:border-[#8AB4F8]"
              />
              <button
                type="button"
                onClick={() => handleAddSubject()}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#F5F5F5] bg-[#181818] border border-[#383838] hover:border-[#8AB4F8] rounded-lg transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                Add Subject
              </button>
            </div>

            {subjects.length > 0 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {subjects.map((sub) => (
                  <span
                    key={sub}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded-md bg-[#181818] border border-[#383838] text-[#F5F5F5]"
                  >
                    <span>{sub}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveSubject(sub)}
                      aria-label={`Remove ${sub}`}
                      className="text-[#AEB4BC] hover:text-rose-400"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {suggestedTopics.length > 0 && (
              <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-[#AEB4BC]">Quick add from PDFs &amp; quizzes:</span>
                {suggestedTopics.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => handleAddSubject(item)}
                    className="text-[#8AB4F8] hover:text-[#A8C7FA] hover:underline transition-colors"
                  >
                    + {item}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Optional Study Goals */}
          <div className="space-y-1.5">
            <label htmlFor="planner-study-goals" className="block text-xs font-medium text-[#F5F5F5]">
              Optional Study Goals
            </label>
            <textarea
              id="planner-study-goals"
              rows={2}
              value={studyGoals}
              onChange={(e) => setStudyGoals(e.target.value)}
              placeholder="e.g., Score 85%+ on final exam, finish Chapter 4 practice problems, strengthen weak SQL join topics"
              className="w-full px-3 py-2 text-sm bg-[#181818] border border-[#383838] rounded-lg text-[#F5F5F5] placeholder:text-[#8E959E] focus:outline-none focus:border-[#8AB4F8]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#383838]">
            <div className="text-xs text-[#AEB4BC]">
              {documents.length > 0
                ? `Integrating ${documents.filter((d) => d.processingStatus === 'ready').length} PDF(s), ${weakTopics.length} weak topic(s), and ${completedQuizCount} quiz(zes).`
                : 'No PDFs uploaded yet — Gemini will plan using your subjects, goals, and quiz history.'}
            </div>
            <button
              type="button"
              disabled={generating || adapting}
              onClick={() =>
                runPlanGeneration(
                  activePlan ? 'adapt' : 'generate',
                  activePlan ? 'Updated exam preferences and study goals' : 'Initial personalized schedule'
                )
              }
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 disabled:opacity-60 rounded-lg transition-all whitespace-nowrap shadow-sm"
            >
              {generating || adapting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Sparkles className="w-4 h-4" />
              )}
              {activePlan ? 'Save & Adapt Study Plan' : 'Generate AI Study Plan'}
            </button>
          </div>
        </section>
      )}

      {/* Active Study Plan Dashboard */}
      {activePlan ? (
        <>
          {/* Progress Overview & Visual Charts */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* Daily & Weekly Completion KPIs */}
            <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-4">
              <div className="bg-[#242424] border border-[#383838] rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium font-secondary text-[#AEB4BC]">Today&apos;s Study Overview</span>
                  <span className="text-xs font-mono tabular-nums text-[#FFC107] font-semibold">
                    {todayStats.percent}%
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <div className="text-2xl font-bold text-[#F5F5F5] font-mono tabular-nums">
                    {todayStats.completedCount} / {todayStats.totalCount} tasks
                  </div>
                  <div className="text-xs text-[#AEB4BC] font-mono tabular-nums">
                    {todayStats.completedMinutes}/{todayStats.totalMinutes} min
                  </div>
                </div>
                <div className="h-2 rounded-full bg-[#181818] overflow-hidden">
                  <div
                    className="h-full bg-brand-gradient transition-all duration-300"
                    style={{ width: `${todayStats.percent}%` }}
                  />
                </div>
              </div>

              <div className="bg-[#242424] border border-[#383838] rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium font-secondary text-[#AEB4BC]">Weekly Completion Progress</span>
                  <span className="text-xs font-mono tabular-nums text-[#8AB4F8] font-semibold">
                    {weeklyStats.percent}%
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <div className="text-2xl font-bold text-[#F5F5F5] font-mono tabular-nums">
                    {weeklyStats.completedCount} / {weeklyStats.totalCount} tasks
                  </div>
                  <div className="text-xs text-[#AEB4BC] font-mono tabular-nums">
                    {formatMinutesLabel(weeklyStats.completedMinutes)} / {formatMinutesLabel(weeklyStats.totalMinutes)}
                  </div>
                </div>
                <div className="h-2 rounded-full bg-[#181818] overflow-hidden">
                  <div
                    className="h-full bg-[#8AB4F8] transition-all duration-300"
                    style={{ width: `${weeklyStats.percent}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Weekly Study Load Chart & Topic Mastery Breakdown */}
            <div className="lg:col-span-7 bg-[#242424] border border-[#383838] rounded-xl p-5 flex flex-col justify-between gap-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#F5F5F5] font-display flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[#FF9800]" />
                  Weekly Study Load &amp; Completion
                </h2>
                <div className="flex items-center gap-3 text-[11px] text-[#AEB4BC]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-brand-gradient inline-block" />
                    Completed
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-sm bg-[#383838] inline-block" />
                    Scheduled
                  </span>
                </div>
              </div>

              {/* 7-Day Bar Chart */}
              <div className="grid grid-cols-7 gap-2.5 items-end h-36 pt-3">
                {weekDays.map((day) => {
                  const totalPct =
                    weeklyStats.maxDayMinutes > 0
                      ? Math.round((day.plannedMinutes / weeklyStats.maxDayMinutes) * 100)
                      : 0;
                  const donePct =
                    day.plannedMinutes > 0
                      ? Math.round((day.completedMinutes / day.plannedMinutes) * 100)
                      : 0;
                  const isSelected = day.dateIso === selectedDate;
                  return (
                    <button
                      key={day.dateIso}
                      type="button"
                      onClick={() => {
                        setSelectedDate(day.dateIso);
                        setSubView('daily');
                      }}
                      className="h-full flex flex-col items-center justify-end gap-1.5 group"
                      title={`${day.dayOfWeek} (${day.dateIso}): ${day.completedMinutes}/${day.plannedMinutes} min`}
                    >
                      <span className="text-[10px] font-mono tabular-nums text-[#AEB4BC]">
                        {day.plannedMinutes > 0 ? `${day.plannedMinutes}m` : '—'}
                      </span>
                      <div className="w-full max-w-[34px] h-24 bg-[#181818] border border-[#323232] rounded-md flex items-end overflow-hidden p-0.5">
                        <div
                          className="w-full rounded-sm bg-[#383838] relative overflow-hidden transition-all duration-300"
                          style={{ height: `${Math.max(day.plannedMinutes > 0 ? 10 : 0, totalPct)}%` }}
                        >
                          <div
                            className="absolute bottom-0 left-0 right-0 bg-brand-gradient transition-all duration-300"
                            style={{ height: `${donePct}%` }}
                          />
                        </div>
                      </div>
                      <span
                        className={`text-[11px] font-medium ${
                          isSelected
                            ? 'text-[#FFC107]'
                            : day.dateIso === todayIso
                              ? 'text-[#8AB4F8]'
                              : 'text-[#AEB4BC]'
                        }`}
                      >
                        {day.dayOfWeek}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Topic Mastery Balance */}
              <div className="pt-3 border-t border-[#383838] flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-3 text-[#AEB4BC] font-mono tabular-nums">
                  <span>
                    Weak Focus: <strong className="text-[#FFC107]">{weakTopics.length}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Mastered Revision: <strong className="text-emerald-400">{masteredTopics.length}</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Planned Subjects: <strong className="text-[#F5F5F5]">{activePlan.subjects.length}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => openNewTaskModal(selectedDate)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#8AB4F8] hover:text-[#A8C7FA] hover:underline whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Custom Task
                </button>
              </div>
            </div>
          </div>

          {/* View Switcher & Date Navigation */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#1E1E1E] border border-[#383838] rounded-xl p-2.5">
            <div className="inline-flex items-center gap-1 bg-[#121212] p-1 rounded-lg border border-[#303030]">
              <button
                type="button"
                onClick={() => setSubView('daily')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  subView === 'daily'
                    ? 'bg-[#242424] text-[#FFC107] border border-[#FF9800]/40'
                    : 'text-[#AEB4BC] hover:text-[#F5F5F5]'
                }`}
              >
                <ListChecks className="w-3.5 h-3.5" />
                Daily View
              </button>
              <button
                type="button"
                onClick={() => setSubView('weekly')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  subView === 'weekly'
                    ? 'bg-[#242424] text-[#FFC107] border border-[#FF9800]/40'
                    : 'text-[#AEB4BC] hover:text-[#F5F5F5]'
                }`}
              >
                <Clock className="w-3.5 h-3.5" />
                Weekly Schedule
              </button>
              <button
                type="button"
                onClick={() => setSubView('calendar')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  subView === 'calendar'
                    ? 'bg-[#242424] text-[#FFC107] border border-[#FF9800]/40'
                    : 'text-[#AEB4BC] hover:text-[#F5F5F5]'
                }`}
              >
                <CalendarIcon className="w-3.5 h-3.5" />
                Calendar
              </button>
            </div>

            {subView === 'daily' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedDate(addDaysLocalIso(selectedDate, -1))}
                  aria-label="Previous day"
                  className="p-1.5 text-[#AEB4BC] hover:text-[#F5F5F5] bg-[#242424] border border-[#383838] rounded-md"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDate(todayIso)}
                  className="px-3 py-1.5 text-xs font-medium bg-[#242424] border border-[#383838] hover:border-[#8AB4F8]/50 text-[#F5F5F5] rounded-md whitespace-nowrap"
                >
                  {selectedDate === todayIso ? 'Today' : formatReadableDate(selectedDate)}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDate(addDaysLocalIso(selectedDate, 1))}
                  aria-label="Next day"
                  className="p-1.5 text-[#AEB4BC] hover:text-[#F5F5F5] bg-[#242424] border border-[#383838] rounded-md"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {subView === 'weekly' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setWeekStartIso(addDaysLocalIso(weekStartIso, -7))}
                  aria-label="Previous week"
                  className="p-1.5 text-[#AEB4BC] hover:text-[#F5F5F5] bg-[#242424] border border-[#383838] rounded-md"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono tabular-nums text-[#F5F5F5] px-2 whitespace-nowrap">
                  {formatReadableDate(weekStartIso)} – {formatReadableDate(addDaysLocalIso(weekStartIso, 6))}
                </span>
                <button
                  type="button"
                  onClick={() => setWeekStartIso(addDaysLocalIso(weekStartIso, 7))}
                  aria-label="Next week"
                  className="p-1.5 text-[#AEB4BC] hover:text-[#F5F5F5] bg-[#242424] border border-[#383838] rounded-md"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {subView === 'calendar' && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCalendarMonth((prev) =>
                      prev.month === 0
                        ? { year: prev.year - 1, month: 11 }
                        : { year: prev.year, month: prev.month - 1 }
                    )
                  }
                  aria-label="Previous month"
                  className="p-1.5 text-[#AEB4BC] hover:text-[#F5F5F5] bg-[#242424] border border-[#383838] rounded-md"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-xs font-semibold text-[#F5F5F5] px-2 whitespace-nowrap">
                  {monthTitle}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCalendarMonth((prev) =>
                      prev.month === 11
                        ? { year: prev.year + 1, month: 0 }
                        : { year: prev.year, month: prev.month + 1 }
                    )
                  }
                  aria-label="Next month"
                  className="p-1.5 text-[#AEB4F8] hover:text-[#F5F5F5] bg-[#242424] border border-[#383838] rounded-md"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>

          {/* Main Schedule Content + AI Recommendations */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-4">
              {/* DAILY VIEW */}
              {subView === 'daily' && (
                <section className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-base font-semibold text-[#F5F5F5] font-display">
                      {selectedDate === todayIso
                        ? "Today's Study Tasks"
                        : `${getWeekdayFromIso(selectedDate)} · ${formatReadableDate(selectedDate)}`}
                    </h3>
                    <button
                      type="button"
                      onClick={() => openNewTaskModal(selectedDate)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-[#F5F5F5] bg-[#242424] border border-[#383838] hover:border-[#FF9800]/50 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#FF9800]" />
                      Add Task
                    </button>
                  </div>

                  {selectedDateTasks.length === 0 ? (
                    <div className="bg-[#242424] border border-[#383838] rounded-xl p-8 text-center space-y-3">
                      <CheckCircle2 className="w-7 h-7 text-[#8AB4F8] mx-auto" />
                      <div className="text-sm font-medium text-[#F5F5F5]">
                        No study tasks scheduled for {formatReadableDate(selectedDate)}
                      </div>
                      <p className="text-xs text-[#AEB4BC] max-w-sm mx-auto">
                        This may be a rest day in your weekly preferences, or you can add a custom study task right here.
                      </p>
                      <button
                        type="button"
                        onClick={() => openNewTaskModal(selectedDate)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#121212] bg-brand-gradient rounded-lg"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Schedule Task for This Day
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">{selectedDateTasks.map(renderTaskRow)}</div>
                  )}
                </section>
              )}

              {/* WEEKLY SCHEDULE VIEW */}
              {subView === 'weekly' && (
                <section className="space-y-4">
                  {weekDays.map((day) => {
                    const dayPct =
                      day.tasks.length > 0
                        ? Math.round((day.completedCount / day.tasks.length) * 100)
                        : 0;
                    const isToday = day.dateIso === todayIso;
                    return (
                      <div
                        key={day.dateIso}
                        className={`bg-[#242424] border rounded-xl p-4 space-y-3 ${
                          isToday ? 'border-[#FF9800]/50' : 'border-[#383838]'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold text-[#F5F5F5] font-secondary">
                              {day.dayOfWeek}
                            </span>
                            <span className="text-xs text-[#AEB4BC] font-mono tabular-nums">
                              {formatReadableDate(day.dateIso)}
                            </span>
                            {isToday && (
                              <span className="text-[11px] font-semibold font-secondary text-[#FFC107]">
                                · Today
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-[#AEB4BC]">
                            <span>{day.plannedMinutes} min planned</span>
                            {day.tasks.length > 0 && (
                              <span className="text-[#8AB4F8]">
                                {day.completedCount}/{day.tasks.length} ({dayPct}%)
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => openNewTaskModal(day.dateIso)}
                              className="text-[#8AB4F8] hover:underline font-sans"
                            >
                              + Add
                            </button>
                          </div>
                        </div>

                        {day.tasks.length === 0 ? (
                          <div className="text-xs text-[#8E959E] py-1">
                            Rest / buffer day — no tasks scheduled.
                          </div>
                        ) : (
                          <div className="space-y-2.5">{day.tasks.map(renderTaskRow)}</div>
                        )}
                      </div>
                    );
                  })}
                </section>
              )}

              {/* INTERACTIVE CALENDAR VIEW */}
              {subView === 'calendar' && (
                <section className="space-y-4">
                  <div className="bg-[#242424] border border-[#383838] rounded-xl p-4 space-y-3">
                    <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-[#AEB4BC]">
                      {ALL_WEEKDAYS.map((wd) => (
                        <div key={wd} className="py-1">
                          {wd}
                        </div>
                      ))}
                    </div>
                    <div className="grid grid-cols-7 gap-1.5">
                      {calendarCells.map((cell, idx) => {
                        if (!cell) {
                          return <div key={`empty_${idx}`} className="h-20 rounded-lg bg-[#1A1A1A]/50" />;
                        }
                        const dayTasks = tasksByDate.get(cell.dateIso) ?? [];
                        const doneCount = dayTasks.filter((t) => t.completed).length;
                        const hasOverdue = dayTasks.some(
                          (t) => !t.completed && t.date < todayIso
                        );
                        const isExam = cell.dateIso === activePlan.examDate;
                        const isSelected = cell.dateIso === selectedDate;
                        const isToday = cell.dateIso === todayIso;

                        return (
                          <button
                            key={cell.dateIso}
                            type="button"
                            onClick={() => setSelectedDate(cell.dateIso)}
                            className={`h-20 p-2 rounded-lg border text-left flex flex-col justify-between transition-colors ${
                              isSelected
                                ? 'bg-[#2C2C2C] border-[#FF9800]'
                                : isToday
                                  ? 'bg-[#20252C] border-[#8AB4F8]/60'
                                  : 'bg-[#181818] border-[#303030] hover:border-[#4D4D4D]'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span
                                className={`text-xs font-mono tabular-nums font-semibold ${
                                  isSelected
                                    ? 'text-[#FFC107]'
                                    : isToday
                                      ? 'text-[#8AB4F8]'
                                      : 'text-[#F5F5F5]'
                                }`}
                              >
                                {cell.dayNum}
                              </span>
                              {isExam && (
                                <span className="text-[10px] font-semibold text-[#FFC107]">
                                  Exam
                                </span>
                              )}
                            </div>

                            {dayTasks.length > 0 ? (
                              <div className="space-y-0.5">
                                <div
                                  className={`text-[10px] font-mono tabular-nums truncate ${
                                    hasOverdue
                                      ? 'text-rose-400'
                                      : doneCount === dayTasks.length
                                        ? 'text-emerald-400'
                                        : 'text-[#AEB4BC]'
                                  }`}
                                >
                                  {doneCount}/{dayTasks.length} tasks
                                </div>
                                <div className="h-1 rounded-full bg-[#2A2A2A] overflow-hidden">
                                  <div
                                    className="h-full bg-brand-gradient"
                                    style={{
                                      width: `${Math.round((doneCount / dayTasks.length) * 100)}%`,
                                    }}
                                  />
                                </div>
                              </div>
                            ) : (
                              <span className="text-[10px] text-[#525252]">—</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Selected Day Tasks Below Calendar */}
                  <div className="space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-[#F5F5F5] font-display">
                        Tasks for {formatReadableDate(selectedDate)}
                      </h3>
                      <button
                        type="button"
                        onClick={() => openNewTaskModal(selectedDate)}
                        className="text-xs font-medium text-[#8AB4F8] hover:underline"
                      >
                        + Add Task
                      </button>
                    </div>
                    {selectedDateTasks.length === 0 ? (
                      <div className="bg-[#242424] border border-[#383838] rounded-xl p-5 text-xs text-[#AEB4BC]">
                        No tasks scheduled on {formatReadableDate(selectedDate)}.
                      </div>
                    ) : (
                      selectedDateTasks.map(renderTaskRow)
                    )}
                  </div>
                </section>
              )}
            </div>

            {/* Right Column: AI Recommendations & Topic Priority */}
            <aside className="lg:col-span-4 space-y-4">
              <section className="bg-[#242424] border border-[#383838] rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[#F5F5F5] font-display flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#FFC107]" />
                  AI Study Recommendations
                </h3>
                {activePlan.aiRecommendations.length === 0 ? (
                  <p className="text-xs text-[#AEB4BC]">
                    Complete quizzes or regenerate your plan to receive tailored AI strategy recommendations.
                  </p>
                ) : (
                  <ul className="space-y-2.5 text-xs text-[#E2E4E8] leading-relaxed">
                    {activePlan.aiRecommendations.map((rec, idx) => (
                      <li key={idx} className="flex items-start gap-2">
                        <span className="font-mono tabular-nums text-[#FF9800] font-semibold mt-0.5">
                          {idx + 1}.
                        </span>
                        <span>{rec}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="bg-[#242424] border border-[#383838] rounded-xl p-5 space-y-3">
                <h3 className="text-sm font-semibold text-[#F5F5F5] font-display">
                  Adaptive Topic Balance
                </h3>
                <div className="space-y-2.5 text-xs">
                  <div>
                    <div className="text-[#FFC107] font-medium mb-1">
                      High-Priority Weak Topics ({weakTopics.length})
                    </div>
                    {weakTopics.length === 0 ? (
                      <p className="text-[#AEB4BC]">
                        No weak topics under 75% accuracy right now.
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {weakTopics.slice(0, 5).map((wt) => (
                          <div
                            key={`${wt.documentId}_${wt.topic}`}
                            className="flex items-center justify-between gap-2 text-[#E2E4E8]"
                          >
                            <span className="truncate">{wt.topic}</span>
                            <span className="font-mono tabular-nums text-[#FFC107] shrink-0">
                              {wt.accuracy}%
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-2.5 border-t border-[#383838]">
                    <div className="text-emerald-400 font-medium mb-1">
                      Mastered Maintenance ({masteredTopics.length})
                    </div>
                    {masteredTopics.length === 0 ? (
                      <p className="text-[#AEB4BC]">
                        Topics at 75%+ quiz accuracy appear here for light spaced repetition.
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {masteredTopics.slice(0, 5).map((mt) => (
                          <div
                            key={`${mt.documentId}_${mt.topic}`}
                            className="flex items-center justify-between gap-2 text-[#E2E4E8]"
                          >
                            <span className="truncate">{mt.topic}</span>
                            <span className="font-mono tabular-nums text-emerald-400 shrink-0">
                              {mt.accuracy}%
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            </aside>
          </div>
        </>
      ) : !showPreferences ? (
        <div className="bg-[#242424] border border-[#383838] rounded-xl p-10 text-center space-y-3">
          <CalendarIcon className="w-8 h-8 text-[#FF9800] mx-auto" />
          <h2 className="text-base font-semibold text-[#F5F5F5]">No Active Study Plan Yet</h2>
          <p className="text-xs text-[#AEB4BC] max-w-md mx-auto">
            Set your exam date, daily study budget, and subjects to let Gemini generate an adaptive daily and weekly schedule.
          </p>
          <button
            type="button"
            onClick={() => setShowPreferences(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#121212] bg-brand-gradient rounded-lg"
          >
            Configure Study Plan
          </button>
        </div>
      ) : null}

      {/* Edit / Add Task Modal */}
      {editingTask && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#242424] border border-[#383838] rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-[#F5F5F5] font-display">
                {isCreatingTask ? 'Add Study Task' : 'Edit & Reschedule Task'}
              </h3>
              <button
                type="button"
                onClick={() => {
                  setEditingTask(null);
                  setIsCreatingTask(false);
                }}
                className="p-1 text-[#AEB4BC] hover:text-[#F5F5F5]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
              <div className="sm:col-span-2 space-y-1">
                <label className="text-[#AEB4BC] font-medium">Topic or Chapter</label>
                <input
                  type="text"
                  value={editingTask.topic}
                  onChange={(e) =>
                    setEditingTask({ ...editingTask, topic: e.target.value })
                  }
                  placeholder="e.g., Database Indexing & B-Trees"
                  className="w-full px-3 py-2 text-sm bg-[#181818] border border-[#383838] rounded-lg text-[#F5F5F5] focus:outline-none focus:border-[#8AB4F8]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[#AEB4BC] font-medium">Subject</label>
                <input
                  type="text"
                  value={editingTask.subject}
                  onChange={(e) =>
                    setEditingTask({ ...editingTask, subject: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#181818] border border-[#383838] rounded-lg text-[#F5F5F5] focus:outline-none focus:border-[#8AB4F8]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[#AEB4BC] font-medium">Scheduled Date</label>
                <input
                  type="date"
                  value={editingTask.date}
                  onChange={(e) =>
                    setEditingTask({ ...editingTask, date: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#181818] border border-[#383838] rounded-lg text-[#F5F5F5] focus:outline-none focus:border-[#8AB4F8]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[#AEB4BC] font-medium">Duration (minutes)</label>
                <input
                  type="number"
                  min={5}
                  max={240}
                  step={5}
                  value={editingTask.durationMinutes}
                  onChange={(e) =>
                    setEditingTask({
                      ...editingTask,
                      durationMinutes: Number(e.target.value) || 30,
                    })
                  }
                  className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#181818] border border-[#383838] rounded-lg text-[#F5F5F5] focus:outline-none focus:border-[#8AB4F8]"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[#AEB4BC] font-medium">Activity Type</label>
                <select
                  value={editingTask.activityType}
                  onChange={(e) =>
                    setEditingTask({
                      ...editingTask,
                      activityType: e.target.value as PlannerActivityType,
                    })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#181818] border border-[#383838] rounded-lg text-[#F5F5F5] focus:outline-none focus:border-[#8AB4F8]"
                >
                  {Object.entries(ACTIVITY_LABELS).map(([k, label]) => (
                    <option key={k} value={k}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[#AEB4BC] font-medium">Priority</label>
                <select
                  value={editingTask.priority}
                  onChange={(e) =>
                    setEditingTask({
                      ...editingTask,
                      priority: e.target.value as PlannerPriority,
                    })
                  }
                  className="w-full px-3 py-2 text-sm bg-[#181818] border border-[#383838] rounded-lg text-[#F5F5F5] focus:outline-none focus:border-[#8AB4F8]"
                >
                  <option value="high">High Priority</option>
                  <option value="medium">Medium Priority</option>
                  <option value="low">Maintenance (Low)</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-[#AEB4BC] font-medium">Chapter / Page Reference</label>
                <input
                  type="text"
                  value={editingTask.chapterRef}
                  onChange={(e) =>
                    setEditingTask({ ...editingTask, chapterRef: e.target.value })
                  }
                  placeholder="Optional (e.g., Ch. 3)"
                  className="w-full px-3 py-2 text-sm bg-[#181818] border border-[#383838] rounded-lg text-[#F5F5F5] focus:outline-none focus:border-[#8AB4F8]"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <label className="text-[#AEB4BC] font-medium">Study Notes</label>
                <textarea
                  rows={2}
                  value={editingTask.notes}
                  onChange={(e) =>
                    setEditingTask({ ...editingTask, notes: e.target.value })
                  }
                  placeholder="Optional focus instructions for this session"
                  className="w-full px-3 py-2 text-sm bg-[#181818] border border-[#383838] rounded-lg text-[#F5F5F5] focus:outline-none focus:border-[#8AB4F8]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#383838]">
              <button
                type="button"
                onClick={() => {
                  setEditingTask(null);
                  setIsCreatingTask(false);
                }}
                className="px-4 py-2 text-xs font-medium text-[#AEB4BC] hover:text-[#F5F5F5] bg-[#181818] border border-[#383838] rounded-lg"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingTask || !editingTask.topic.trim()}
                onClick={() => handleSaveEditedTask(editingTask)}
                className="px-4 py-2 text-xs font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 disabled:opacity-50 rounded-lg"
              >
                {savingTask ? 'Saving...' : isCreatingTask ? 'Add Task' : 'Save Changes'}
              </button>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
