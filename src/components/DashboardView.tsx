import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  Bot,
  CalendarDays,
  CheckCircle2,
  FileText,
  FileUp,
  TrendingUp,
} from 'lucide-react';
import { motion } from 'motion/react';
import { formatReadableDate, getLocalTodayIso } from '../services/studyPlannerHelpers.ts';
import type { StudyDocument, StudyPlan, StudyQuiz, StudyStudioTab, UserProfile } from '../types.ts';

interface DashboardViewProps {
  profile: UserProfile | null;
  documents: StudyDocument[];
  quizzes: StudyQuiz[];
  activePlan: StudyPlan | null;
  onOpenUpload: () => void;
  onOpenAiTutor: () => void;
  onOpenPlanner: () => void;
  onOpenDocument: (docId: string, initialTab?: StudyStudioTab) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function DashboardView({
  profile,
  documents,
  quizzes,
  activePlan,
  onOpenUpload,
  onOpenAiTutor,
  onOpenPlanner,
  onOpenDocument,
}: DashboardViewProps) {
  const completedQuizzes = quizzes.filter((q) => q.status === 'completed');
  const weakTopics = (profile?.weakTopics ?? []).filter((w) => w.accuracy < 75);
  const avgScore =
    completedQuizzes.length > 0
      ? Math.round(
          completedQuizzes.reduce((sum, q) => sum + q.scorePercent, 0) / completedQuizzes.length
        )
      : 0;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="max-w-6xl mx-auto p-6 lg:p-8 space-y-8"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight font-display">
            <span className="text-brand-gradient">Study Progress Dashboard</span>
          </h1>
          <p className="text-sm text-[#AEB4BC] mt-1">
            Track completed quizzes, weak topics, and recent study documents
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenUpload}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 rounded-lg transition-all duration-200 whitespace-nowrap shrink-0 shadow-sm"
        >
          <FileUp className="w-4 h-4" />
          Upload Study PDF
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#242424] border border-[#383838] hover:border-[#4D4D4D] rounded-xl p-5 space-y-1 transition-colors duration-200">
          <div className="text-xs font-medium font-secondary text-[#AEB4BC]">Study Documents</div>
          <div className="text-2xl font-bold text-[#F5F5F5] font-mono tabular-nums">
            {documents.length}
          </div>
        </div>
        <div className="bg-[#242424] border border-[#383838] hover:border-[#4D4D4D] rounded-xl p-5 space-y-1 transition-colors duration-200">
          <div className="text-xs font-medium font-secondary text-[#AEB4BC]">Quizzes Completed</div>
          <div className="text-2xl font-bold text-[#F5F5F5] font-mono tabular-nums">
            {completedQuizzes.length}
          </div>
        </div>
        <div className="bg-[#242424] border border-[#383838] hover:border-[#8AB4F8]/40 rounded-xl p-5 space-y-1 transition-colors duration-200">
          <div className="text-xs font-medium font-secondary text-[#AEB4BC]">Average Quiz Score</div>
          <div className="text-2xl font-bold text-[#8AB4F8] font-mono tabular-nums">
            {completedQuizzes.length > 0 ? `${avgScore}%` : '—'}
          </div>
        </div>
        <div className="bg-[#242424] border border-[#383838] hover:border-[#FF9800]/50 rounded-xl p-5 space-y-1 transition-colors duration-200">
          <div className="text-xs font-medium font-secondary text-[#AEB4BC]">Weak Topics to Review</div>
          <div className="text-2xl font-bold text-[#FFC107] font-mono tabular-nums">
            {weakTopics.length}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-[#242424] border border-[#383838] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#F5F5F5] font-display flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-[#FFC107]" />
              Weak Topics Priority
            </h2>
            <span className="text-xs text-[#AEB4BC]">&lt; 75% accuracy</span>
          </div>

          {weakTopics.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <CheckCircle2 className="w-6 h-6 text-emerald-400 mx-auto" />
              <p className="text-xs text-[#AEB4BC] max-w-xs mx-auto">
                {completedQuizzes.length === 0
                  ? 'Complete your first quiz to identify concepts that need extra review.'
                  : 'Great work—no weak topics below 75% accuracy right now.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#383838]">
              {weakTopics.slice(0, 6).map((wt) => (
                <div
                  key={`${wt.documentId}_${wt.topic}`}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-[#F5F5F5] truncate">{wt.topic}</div>
                    <div className="text-xs text-[#AEB4BC] truncate mt-0.5 font-mono tabular-nums">
                      {wt.documentTitle} · {wt.accuracy}% ({wt.attempts} attempts)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenDocument(wt.documentId, 'quiz')}
                    className="px-3 py-1.5 text-xs font-semibold text-[#FFC107] bg-[#FF9800]/15 border border-[#FF9800]/30 hover:bg-[#FF9800]/25 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Practice
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-7 bg-[#242424] border border-[#383838] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#F5F5F5] font-display flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#8AB4F8]" />
              Recent Quiz History
            </h2>
            <span className="text-xs font-mono tabular-nums text-[#AEB4BC]">
              {quizzes.length} total
            </span>
          </div>

          {quizzes.length === 0 ? (
            <div className="py-8 text-center text-xs text-[#AEB4BC]">
              Your completed quizzes and scores will appear here.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#383838] text-[#AEB4BC]">
                    <th className="py-2 pr-3 font-medium">Document</th>
                    <th className="py-2 px-3 font-medium">Mode</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 px-3 font-medium text-right">Score</th>
                    <th className="py-2 pl-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#323232]">
                  {quizzes.slice(0, 8).map((q) => (
                    <tr key={q.id} className="hover:bg-[#2C2C2C] transition-colors">
                      <td className="py-2.5 pr-3 font-medium text-[#F5F5F5] max-w-[180px] truncate">
                        {q.documentTitle}
                      </td>
                      <td className="py-2.5 px-3 text-[#AEB4BC] capitalize">
                        {q.effectiveDifficulty}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={
                            q.status === 'completed'
                              ? 'text-emerald-400 font-medium'
                              : q.status === 'pending_retry'
                                ? 'text-[#FFC107] font-medium'
                                : 'text-[#AEB4BC]'
                          }
                        >
                          {q.status === 'completed'
                            ? 'Completed'
                            : q.status === 'pending_retry'
                              ? 'Needs Retry'
                              : 'In Progress'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[#F5F5F5]">
                        {q.status === 'completed' || q.status === 'pending_retry'
                          ? `${q.scorePercent}%`
                          : '—'}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenDocument(q.documentId, 'quiz')}
                          className="text-[#8AB4F8] hover:text-[#A8C7FA] font-medium font-body hover:underline whitespace-nowrap transition-colors"
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Study Buddy AI + Personalized AI Study Planner Launchers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="bg-[#242424] border border-[#383838] hover:border-[#FF9800]/50 rounded-xl p-5 transition-colors duration-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h2 className="text-base font-semibold text-[#F5F5F5] font-display flex items-center gap-2">
              <Bot className="w-4 h-4 text-[#FF9800]" />
              Study Buddy AI Tutor
            </h2>
            <p className="text-xs text-[#AEB4BC]">
              Ask academic questions, debug code, generate custom quizzes, or review concepts without uploading a PDF.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenAiTutor}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 rounded-lg transition-all whitespace-nowrap shrink-0"
          >
            Chat Now
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </section>

        <section className="bg-[#242424] border border-[#383838] hover:border-[#FF9800]/50 rounded-xl p-5 transition-colors duration-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          {(() => {
            const todayIso = getLocalTodayIso();
            const todaysTasks = (activePlan?.tasks ?? []).filter((t) => t.date === todayIso);
            const doneToday = todaysTasks.filter((t) => t.completed).length;
            return (
              <>
                <div className="space-y-1 min-w-0">
                  <h2 className="text-base font-semibold text-[#F5F5F5] font-display flex items-center gap-2">
                    <CalendarDays className="w-4 h-4 text-[#FF9800]" />
                    Personalized AI Study Planner
                  </h2>
                  {activePlan ? (
                    <p className="text-xs text-[#AEB4BC] font-mono tabular-nums">
                      Target: {formatReadableDate(activePlan.examDate)} · Today: {doneToday}/
                      {todaysTasks.length} tasks done · {activePlan.dailyStudyMinutes} min/day
                    </p>
                  ) : (
                    <p className="text-xs text-[#AEB4BC]">
                      Generate an adaptive daily &amp; weekly study schedule around your exam date and weak topics.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={onOpenPlanner}
                  className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#FFC107] bg-[#FF9800]/15 border border-[#FF9800]/40 hover:bg-[#FF9800]/25 rounded-lg transition-colors whitespace-nowrap shrink-0"
                >
                  {activePlan ? 'Open Study Planner' : 'Create Study Plan'}
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </>
            );
          })()}
        </section>
      </div>

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-[#F5F5F5] font-display">
            Your Study Library
          </h2>
        </div>

        {documents.length === 0 ? (
          <div className="bg-[#242424] border border-[#383838] rounded-xl p-10 text-center space-y-3">
            <BookOpen className="w-8 h-8 text-[#FF9800] mx-auto" />
            <h3 className="text-base font-semibold text-[#F5F5F5]">
              Upload your first PDF to start studying
            </h3>
            <p className="text-sm text-[#AEB4BC] max-w-md mx-auto">
              Study Buddy will extract pages, sync your PDF to the cloud, and generate summaries, exam topics, flashcards, quizzes, and grounded Q&amp;A.
            </p>
            <button
              type="button"
              onClick={onOpenUpload}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 rounded-lg transition-all duration-200"
            >
              <FileUp className="w-4 h-4" />
              Upload PDF
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {documents.map((doc) => (
              <button
                key={doc.id}
                type="button"
                onClick={() => onOpenDocument(doc.id, 'overview')}
                className="text-left bg-[#242424] border border-[#383838] hover:border-[#FF9800]/60 hover:bg-[#2A2A2A] rounded-xl p-5 transition-all duration-200 flex flex-col justify-between gap-4 group"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <FileText className="w-5 h-5 text-[#FF9800] shrink-0" />
                    <ArrowRight className="w-4 h-4 text-[#AEB4BC] group-hover:text-[#FFC107] group-hover:translate-x-0.5 transition-all shrink-0" />
                  </div>
                  <h3 className="text-sm font-semibold text-[#F5F5F5] line-clamp-2">
                    {doc.title}
                  </h3>
                  <div className="text-xs text-[#AEB4BC] font-mono tabular-nums">
                    {doc.pageCount} pages · {formatBytes(doc.fileSizeBytes)} ·{' '}
                    {doc.chapters.length} chapters
                  </div>
                </div>
                <div className="pt-3 border-t border-[#383838] flex items-center justify-between text-xs font-medium font-secondary">
                  <span className="text-[#8AB4F8] group-hover:text-[#A8C7FA] transition-colors">
                    Open Split-Screen Studio
                  </span>
                  <span
                    className={
                      doc.processingStatus === 'ready'
                        ? 'text-emerald-400'
                        : doc.processingStatus === 'failed'
                          ? 'text-rose-400'
                          : 'text-[#FFC107]'
                    }
                  >
                    {doc.processingStatus === 'ready'
                      ? 'Ready'
                      : doc.processingStatus === 'failed'
                        ? 'Needs Attention'
                        : 'Processing'}
                  </span>
                </div>
              </button>
            ))}
          </div>
        )}
      </section>
    </motion.div>
  );
}
