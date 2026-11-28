import {
  AlertTriangle,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileText,
  FileUp,
  TrendingUp,
} from 'lucide-react';
import type { StudyDocument, StudyQuiz, StudyStudioTab, UserProfile } from '../types.ts';

interface DashboardViewProps {
  profile: UserProfile | null;
  documents: StudyDocument[];
  quizzes: StudyQuiz[];
  onOpenUpload: () => void;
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
  onOpenUpload,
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
    <div className="max-w-6xl mx-auto p-6 lg:p-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1528] tracking-tight font-display">
            Study Progress Dashboard
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Track completed quizzes, weak topics, and recent study documents
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenUpload}
          className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#6D28D9] hover:bg-[#5B21B6] rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          <FileUp className="w-4 h-4" />
          Upload Study PDF
        </button>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500">Study Documents</div>
          <div className="text-2xl font-bold text-[#0B1528] font-mono tabular-nums">
            {documents.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500">Quizzes Completed</div>
          <div className="text-2xl font-bold text-[#0B1528] font-mono tabular-nums">
            {completedQuizzes.length}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500">Average Quiz Score</div>
          <div className="text-2xl font-bold text-[#1E3A8A] font-mono tabular-nums">
            {completedQuizzes.length > 0 ? `${avgScore}%` : '—'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-1">
          <div className="text-xs font-medium text-slate-500">Weak Topics to Review</div>
          <div className="text-2xl font-bold text-[#6D28D9] font-mono tabular-nums">
            {weakTopics.length}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 font-display flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-600" />
              Weak Topics Priority
            </h2>
            <span className="text-xs text-slate-500">&lt; 75% accuracy</span>
          </div>

          {weakTopics.length === 0 ? (
            <div className="py-8 text-center space-y-2">
              <CheckCircle2 className="w-6 h-6 text-emerald-600 mx-auto" />
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                {completedQuizzes.length === 0
                  ? 'Complete your first quiz to identify concepts that need extra review.'
                  : 'Great work—no weak topics below 75% accuracy right now.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {weakTopics.slice(0, 6).map((wt) => (
                <div
                  key={`${wt.documentId}_${wt.topic}`}
                  className="py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">{wt.topic}</div>
                    <div className="text-xs text-slate-500 truncate mt-0.5 font-mono tabular-nums">
                      {wt.documentTitle} · {wt.accuracy}% ({wt.attempts} attempts)
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenDocument(wt.documentId, 'quiz')}
                    className="px-3 py-1.5 text-xs font-semibold text-[#6D28D9] bg-violet-50 hover:bg-violet-100 rounded-lg transition-colors whitespace-nowrap shrink-0"
                  >
                    Practice
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-slate-900 font-display flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#1E3A8A]" />
              Recent Quiz History
            </h2>
            <span className="text-xs font-mono tabular-nums text-slate-500">
              {quizzes.length} total
            </span>
          </div>

          {quizzes.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-500">
              Your completed quizzes and scores will appear here.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3 font-medium">Document</th>
                    <th className="py-2 px-3 font-medium">Mode</th>
                    <th className="py-2 px-3 font-medium">Status</th>
                    <th className="py-2 px-3 font-medium text-right">Score</th>
                    <th className="py-2 pl-3 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {quizzes.slice(0, 8).map((q) => (
                    <tr key={q.id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-medium text-slate-900 max-w-[180px] truncate">
                        {q.documentTitle}
                      </td>
                      <td className="py-2.5 px-3 text-slate-600 capitalize">
                        {q.effectiveDifficulty}
                      </td>
                      <td className="py-2.5 px-3">
                        <span
                          className={
                            q.status === 'completed'
                              ? 'text-emerald-700 font-medium'
                              : q.status === 'pending_retry'
                                ? 'text-amber-700 font-medium'
                                : 'text-slate-600'
                          }
                        >
                          {q.status === 'completed'
                            ? 'Completed'
                            : q.status === 'pending_retry'
                              ? 'Needs Retry'
                              : 'In Progress'}
                        </span>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-slate-900">
                        {q.status === 'completed' || q.status === 'pending_retry'
                          ? `${q.scorePercent}%`
                          : '—'}
                      </td>
                      <td className="py-2.5 pl-3 text-right">
                        <button
                          type="button"
                          onClick={() => onOpenDocument(q.documentId, 'quiz')}
                          className="text-[#1E3A8A] hover:text-[#6D28D9] font-medium hover:underline whitespace-nowrap"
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

      <section className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 font-display">
            Your Study Library
          </h2>
        </div>

        {documents.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
            <BookOpen className="w-8 h-8 text-[#6D28D9] mx-auto" />
            <h3 className="text-base font-semibold text-slate-900">
              Upload your first PDF to start studying
            </h3>
            <p className="text-sm text-slate-500 max-w-md mx-auto">
              Study Buddy will extract pages, sync your PDF to Firebase Storage, and generate summaries, exam topics, flashcards, quizzes, and grounded Q&amp;A.
            </p>
            <button
              type="button"
              onClick={onOpenUpload}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-[#0B1528] hover:bg-[#172554] rounded-lg transition-colors"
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
                className="text-left bg-white border border-slate-200 hover:border-violet-400 rounded-xl p-5 transition-colors flex flex-col justify-between gap-4 group"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <FileText className="w-5 h-5 text-[#1E3A8A] shrink-0" />
                    <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#6D28D9] transition-colors shrink-0" />
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900 line-clamp-2">
                    {doc.title}
                  </h3>
                  <div className="text-xs text-slate-500 font-mono tabular-nums">
                    {doc.pageCount} pages · {formatBytes(doc.fileSizeBytes)} ·{' '}
                    {doc.chapters.length} chapters
                  </div>
                </div>
                <div className="pt-3 border-t border-slate-100 flex items-center justify-between text-xs font-medium text-[#6D28D9]">
                  <span>Open Split-Screen Studio</span>
                  <span>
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
    </div>
  );
}
