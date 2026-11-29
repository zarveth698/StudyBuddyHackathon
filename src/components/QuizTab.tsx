import {
  AlertCircle,
  Check,
  CheckCircle2,
  HelpCircle,
  Loader2,
  RefreshCw,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  createStudyQuiz,
  recordQuizAnalyticsToUserProfile,
  saveQuizGradingOutcome,
} from '../services/firestoreSync.ts';
import { requestAdaptiveQuiz, requestQuizGrading } from '../services/studyApi.ts';
import type {
  ExtractedPage,
  QuestionType,
  QuizAnswerEntry,
  QuizDifficulty,
  StudyDocument,
  StudyQuiz,
  UserProfile,
} from '../types.ts';

interface QuizTabProps {
  uid: string;
  profile: UserProfile | null;
  document: StudyDocument;
  pages: ExtractedPage[];
  allQuizzes: StudyQuiz[];
  onJumpToPage: (page: number) => void;
}

export function QuizTab({
  uid,
  profile,
  document,
  pages,
  allQuizzes,
  onJumpToPage,
}: QuizTabProps) {
  const docQuizzes = useMemo(
    () => allQuizzes.filter((q) => q.documentId === document.id),
    [allQuizzes, document.id]
  );

  const [selectedQuizId, setSelectedQuizId] = useState<string | null>(null);
  const [questionCount, setQuestionCount] = useState(5);
  const [difficulty, setDifficulty] = useState<QuizDifficulty>('adaptive');
  const [selectedTypes, setSelectedTypes] = useState<QuestionType[]>(['mcq']);
  const [generating, setGenerating] = useState(false);
  const [grading, setGrading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedAction, setLastFailedAction] = useState<'generate' | 'grade' | null>(null);
  const [draftAnswers, setDraftAnswers] = useState<Record<string, string>>({});

  const activeQuiz = useMemo(() => {
    if (selectedQuizId) {
      return docQuizzes.find((q) => q.id === selectedQuizId) ?? null;
    }
    return docQuizzes[0] ?? null;
  }, [docQuizzes, selectedQuizId]);

  const docWeakTopics = useMemo(
    () => (profile?.weakTopics ?? []).filter((w) => w.documentId === document.id),
    [profile?.weakTopics, document.id]
  );

  const latestCompletedScore = useMemo(() => {
    const completed = docQuizzes.find((q) => q.status === 'completed');
    return completed ? completed.scorePercent : null;
  }, [docQuizzes]);

  function toggleType(t: QuestionType) {
    setSelectedTypes((prev) => {
      if (prev.includes(t)) {
        return prev.length > 1 ? prev.filter((item) => item !== t) : prev;
      }
      return [...prev, t];
    });
  }

  async function handleGenerateQuiz() {
    if (pages.length === 0) return;
    setGenerating(true);
    setErrorMsg(null);
    setLastFailedAction(null);
    try {
      const result = await requestAdaptiveQuiz({
        title: document.title,
        pages,
        count: questionCount,
        difficulty,
        questionTypes: [...selectedTypes],
        weakTopics: docWeakTopics,
        recentScorePercent: latestCompletedScore,
      });

      const strictlyMatchingQuestions = result.questions.filter((q) =>
        selectedTypes.includes(q.type)
      );
      if (strictlyMatchingQuestions.length === 0) {
        throw new Error('Generated quiz did not match your selected question type(s). Please try again.');
      }

      const quizId = `quiz_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await createStudyQuiz({
        uid,
        quizId,
        documentId: document.id,
        documentTitle: document.title,
        difficulty,
        effectiveDifficulty: result.effectiveDifficulty,
        targetedWeakTopics: result.targetedWeakTopics,
        questions: strictlyMatchingQuestions,
      });
      setDraftAnswers({});
      setSelectedQuizId(quizId);
    } catch (err) {
      setLastFailedAction('generate');
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate quiz.');
    } finally {
      setGenerating(false);
    }
  }

  async function submitForGrading(quiz: StudyQuiz, answersList: QuizAnswerEntry[]) {
    setGrading(true);
    setErrorMsg(null);
    setLastFailedAction(null);
    try {
      const outcome = await requestQuizGrading({
        questions: quiz.questions,
        answers: answersList,
        pages,
      });

      await saveQuizGradingOutcome({
        uid,
        quizId: quiz.id,
        answers: answersList,
        gradingResults: outcome.gradingResults,
        status: outcome.status,
        scorePercent: outcome.scorePercent,
        totalEarned: outcome.totalEarned,
        totalPossible: outcome.totalPossible,
        weakTopicsDetected: outcome.weakTopicsDetected,
      });

      if (outcome.status === 'completed') {
        const prevCompleted = allQuizzes.filter(
          (q) => q.status === 'completed' && q.id !== quiz.id
        );
        await recordQuizAnalyticsToUserProfile({
          uid,
          documentId: document.id,
          documentTitle: document.title,
          questions: quiz.questions,
          gradingResults: outcome.gradingResults,
          allCompletedQuizzes: prevCompleted,
          currentQuizScorePercent: outcome.scorePercent,
        });
      }
    } catch (err) {
      setLastFailedAction('grade');
      setErrorMsg(err instanceof Error ? err.message : 'Quiz grading failed. Please retry.');
    } finally {
      setGrading(false);
    }
  }

  async function handleSubmitQuiz() {
    if (!activeQuiz) return;
    const answersList: QuizAnswerEntry[] = activeQuiz.questions.map((q) => ({
      questionId: q.id,
      answer: draftAnswers[q.id] ?? '',
    }));
    await submitForGrading(activeQuiz, answersList);
  }

  async function handleRetryPendingGrading() {
    if (!activeQuiz) return;
    const answersList =
      activeQuiz.answers.length > 0
        ? activeQuiz.answers
        : activeQuiz.questions.map((q) => ({
            questionId: q.id,
            answer: draftAnswers[q.id] ?? '',
          }));
    await submitForGrading(activeQuiz, answersList);
  }

  return (
    <div className="space-y-6">
      <div className="bg-[#242424] border border-[#383838] rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-semibold font-display">
              <span className="text-brand-gradient">Adaptive Quiz Generator</span>
            </h2>
            <p className="text-xs text-[#AEB4BC] mt-0.5">
              MCQs, True/False, and rubric-graded Short Answers grounded in this document
            </p>
          </div>
          {docQuizzes.length > 0 && (
            <select
              value={activeQuiz?.id || ''}
              onChange={(e) => setSelectedQuizId(e.target.value)}
              aria-label="Select quiz attempt"
              className="text-xs border border-[#383838] rounded-lg px-3 py-1.5 bg-[#181818] text-[#F5F5F5] font-medium focus:outline-none focus:border-[#8AB4F8]"
            >
              {docQuizzes.map((q, idx) => (
                <option key={q.id} value={q.id}>
                  Attempt #{docQuizzes.length - idx} · {q.effectiveDifficulty} ·{' '}
                  {q.status === 'completed' ? `${q.scorePercent}%` : q.status.replace('_', ' ')}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-3 border-t border-[#383838]">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#AEB4BC]">Questions</label>
            <div className="flex items-center gap-1 p-1 bg-[#181818] border border-[#383838] rounded-lg">
              {[5, 10, 15].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setQuestionCount(n)}
                  className={`flex-1 py-1.5 text-xs font-mono tabular-nums font-medium rounded-md transition-colors ${
                    questionCount === n
                      ? 'bg-[#242424] text-[#FFC107]'
                      : 'text-[#AEB4BC] hover:text-[#F5F5F5]'
                  }`}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#AEB4BC]">Difficulty</label>
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value as QuizDifficulty)}
              aria-label="Quiz difficulty"
              className="w-full px-3 py-2 text-xs font-medium border border-[#383838] rounded-lg bg-[#181818] text-[#F5F5F5] focus:outline-none focus:border-[#8AB4F8]"
            >
              <option value="adaptive">Adaptive (Weak-Topic Focus)</option>
              <option value="easy">Easy</option>
              <option value="medium">Medium</option>
              <option value="hard">Hard</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-[#AEB4BC]">Question Types</label>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'mcq', label: 'MCQ' },
                  { id: 'true_false', label: 'True / False' },
                  { id: 'short_answer', label: 'Short Answer' },
                ] as const
              ).map((t) => {
                const active = selectedTypes.includes(t.id);
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleType(t.id)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border transition-all duration-150 ${
                      active
                        ? 'bg-[#FF9800]/15 text-[#FFC107] border-[#FF9800]/50'
                        : 'bg-[#181818] text-[#AEB4BC] border-[#383838] hover:text-[#F5F5F5] hover:border-[#4D4D4D]'
                    }`}
                  >
                    {active && <Check className="w-3 h-3 shrink-0 text-[#FF9800]" />}
                    {t.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[11px] text-[#AEB4BC]">
              Selected:{' '}
              {selectedTypes
                .map((t) => (t === 'mcq' ? 'MCQ' : t === 'true_false' ? 'True / False' : 'Short Answer'))
                .join(', ')}
              {selectedTypes.length === 1 ? ' only' : ''}
            </p>
          </div>
        </div>

        {difficulty === 'adaptive' && docWeakTopics.filter((w) => w.accuracy < 75).length > 0 && (
          <div className="p-3 rounded-lg bg-[#FF9800]/10 border border-[#FF9800]/30 text-xs font-body text-[#F5F5F5]">
            <span className="font-semibold font-secondary text-[#FFC107]">Adaptive Mode Active: </span>
            Prioritizing weak topics (
            {docWeakTopics
              .filter((w) => w.accuracy < 75)
              .slice(0, 3)
              .map((w) => `${w.topic} ${w.accuracy}%`)
              .join(', ')}
            ) based on your recent performance.
          </div>
        )}

        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={handleGenerateQuiz}
            disabled={generating || pages.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 disabled:opacity-50 rounded-lg transition-all duration-200 whitespace-nowrap"
          >
            {generating ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Sparkles className="w-3.5 h-3.5" />
            )}
            {generating ? 'Building Quiz...' : 'Generate New Quiz'}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-300 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2 min-w-0 flex-1">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
          {lastFailedAction && (
            <button
              type="button"
              disabled={generating || grading}
              onClick={() => {
                if (lastFailedAction === 'generate') {
                  void handleGenerateQuiz();
                } else {
                  void handleRetryPendingGrading();
                }
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-500 disabled:opacity-50 rounded-md transition-colors shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Try Again
            </button>
          )}
        </div>
      )}

      {!activeQuiz ? (
        <div className="bg-[#242424] border border-[#383838] rounded-xl p-8 text-center space-y-2">
          <HelpCircle className="w-7 h-7 text-[#FF9800] mx-auto" />
          <div className="text-sm font-semibold text-[#F5F5F5]">Ready to test your understanding?</div>
          <p className="text-xs text-[#AEB4BC] max-w-md mx-auto">
            Configure your preferred difficulty and question types above, then click Generate New Quiz.
          </p>
        </div>
      ) : activeQuiz.status === 'in_progress' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#AEB4BC] px-1">
            <span>
              {activeQuiz.questions.length} questions ·{' '}
              {[...new Set(activeQuiz.questions.map((q) => q.type))]
                .map((t) => (t === 'mcq' ? 'MCQ' : t === 'true_false' ? 'True / False' : 'Short Answer'))
                .join(', ')}{' '}
              · Effective difficulty:{' '}
              <strong className="text-[#FFC107] capitalize">{activeQuiz.effectiveDifficulty}</strong>
              {activeQuiz.targetedWeakTopics.length > 0 &&
                ` · Targeting: ${activeQuiz.targetedWeakTopics.join(', ')}`}
            </span>
            <span className="font-mono tabular-nums">
              {Object.values(draftAnswers).filter((v) => v.trim().length > 0).length} /{' '}
              {activeQuiz.questions.length} answered
            </span>
          </div>

          {activeQuiz.questions.map((q, idx) => (
            <div
              key={q.id}
              className="bg-[#242424] border border-[#383838] hover:border-[#4D4D4D] rounded-xl p-5 space-y-3 transition-colors"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="text-xs font-medium text-[#AEB4BC]">
                  Question {idx + 1} · {q.topic} ·{' '}
                  <span className="capitalize font-secondary text-[#FFC107]">{q.type.replace('_', ' ')}</span>
                </div>
                <button
                  type="button"
                  onClick={() => onJumpToPage(q.pageRef)}
                  className="text-xs font-mono tabular-nums text-[#8AB4F8] hover:text-[#A8C7FA] hover:underline shrink-0"
                >
                  Page {q.pageRef}
                </button>
              </div>

              <p className="text-sm font-semibold font-secondary text-[#F5F5F5] leading-relaxed">{q.prompt}</p>

              {q.type === 'short_answer' ? (
                <div className="space-y-2">
                  <textarea
                    rows={3}
                    value={draftAnswers[q.id] ?? ''}
                    onChange={(e) =>
                      setDraftAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                    }
                    placeholder="Write your answer in your own words..."
                    className="w-full px-3.5 py-2.5 text-sm bg-[#181818] border border-[#383838] rounded-lg text-[#F5F5F5] placeholder:text-[#8E959E] focus:outline-none focus:border-[#8AB4F8]"
                  />
                  <div className="text-[11px] text-[#AEB4BC]">
                    Evaluated by AI semantic rubric grading (partial credit supported).
                  </div>
                </div>
              ) : (
                <div className="space-y-2">
                  {q.options.map((opt) => {
                    const checked = (draftAnswers[q.id] ?? '') === opt;
                    return (
                      <label
                        key={opt}
                        className={`flex items-center gap-3 p-3 rounded-lg border cursor-pointer text-sm transition-all duration-150 ${
                          checked
                            ? 'border-[#FF9800]/60 bg-[#FF9800]/10 text-[#F5F5F5]'
                            : 'border-[#383838] bg-[#181818] hover:bg-[#2A2A2A] text-[#AEB4BC] hover:text-[#F5F5F5]'
                        }`}
                      >
                        <input
                          type="radio"
                          name={`q_${activeQuiz.id}_${q.id}`}
                          checked={checked}
                          onChange={() =>
                            setDraftAnswers((prev) => ({ ...prev, [q.id]: opt }))
                          }
                          className="accent-[#FF9800]"
                        />
                        <span>{opt}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          ))}

          <div className="flex justify-end">
            <button
              type="button"
              onClick={handleSubmitQuiz}
              disabled={grading}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 disabled:opacity-60 rounded-lg transition-all duration-200"
            >
              {grading && <Loader2 className="w-4 h-4 animate-spin" />}
              {grading ? 'Grading Answers...' : 'Submit & Grade Quiz'}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="bg-[#242424] border border-[#383838] rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-xs font-medium font-secondary text-[#AEB4BC]">
                {activeQuiz.status === 'pending_retry'
                  ? 'Partial Grading — Action Needed'
                  : 'Quiz Completed'}
              </div>
              <div className="text-2xl font-bold font-mono tabular-nums">
                <span className="text-brand-gradient">
                  {activeQuiz.scorePercent}% ({activeQuiz.totalEarned} / {activeQuiz.totalPossible})
                </span>
              </div>
              {activeQuiz.weakTopicsDetected.length > 0 && (
                <div className="text-xs text-[#FFC107]">
                  Topics to review: {activeQuiz.weakTopicsDetected.join(', ')}
                </div>
              )}
            </div>

            {activeQuiz.status === 'pending_retry' && (
              <button
                type="button"
                onClick={handleRetryPendingGrading}
                disabled={grading}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#121212] bg-[#FFC107] hover:bg-[#FFCA28] disabled:opacity-50 rounded-lg transition-colors"
              >
                {grading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5" />
                )}
                Retry AI Grading
              </button>
            )}
          </div>

          {activeQuiz.questions.map((q) => {
            const answerEntry = activeQuiz.answers.find((a) => a.questionId === q.id);
            const result = activeQuiz.gradingResults.find((r) => r.questionId === q.id);

            return (
              <div
                key={q.id}
                className="bg-[#242424] border border-[#383838] rounded-xl p-5 space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-semibold">
                    {result?.gradingStatus === 'pending_retry' ? (
                      <span className="inline-flex items-center gap-1 text-[#FFC107]">
                        <AlertCircle className="w-4 h-4" />
                        Pending Retry
                      </span>
                    ) : result?.verdict === 'correct' ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400">
                        <CheckCircle2 className="w-4 h-4" />
                        Correct ({result.earned}/{result.maxPoints})
                      </span>
                    ) : result?.verdict === 'partial' ? (
                      <span className="inline-flex items-center gap-1 text-[#FFC107]">
                        <AlertCircle className="w-4 h-4" />
                        Partial Credit ({result.earned}/{result.maxPoints})
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-rose-400">
                        <XCircle className="w-4 h-4" />
                        Incorrect ({result?.earned ?? 0}/{result?.maxPoints ?? 1})
                      </span>
                    )}
                    <span className="text-[#AEB4BC]">·</span>
                    <span className="text-[#AEB4BC] font-normal">{q.topic}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onJumpToPage(q.pageRef)}
                    className="text-xs font-mono tabular-nums text-[#8AB4F8] hover:text-[#A8C7FA] hover:underline shrink-0"
                  >
                    Page {q.pageRef}
                  </button>
                </div>

                <p className="text-sm font-semibold font-secondary text-[#F5F5F5] leading-relaxed">{q.prompt}</p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs font-body">
                  <div className="p-3 rounded-lg bg-[#181818] border border-[#383838]">
                    <div className="font-medium font-secondary text-[#AEB4BC] mb-1">Your Answer</div>
                    <div className="text-[#F5F5F5]">
                      {answerEntry?.answer?.trim() || 'No answer provided'}
                    </div>
                  </div>
                  <div className="p-3 rounded-lg bg-[#181818] border border-[#383838]">
                    <div className="font-medium font-secondary text-[#AEB4BC] mb-1">
                      {q.type === 'short_answer' ? 'Reference Answer' : 'Correct Answer'}
                    </div>
                    <div className="text-[#F5F5F5]">
                      {q.type === 'short_answer' ? q.referenceAnswer : q.correctAnswer}
                    </div>
                  </div>
                </div>

                {result && (
                  <div className="text-xs font-body text-[#AEB4BC] space-y-2 pt-1 leading-relaxed">
                    <div>
                      <span className="font-semibold font-secondary text-[#F5F5F5]">Feedback: </span>
                      {result.feedback}
                    </div>
                    {q.type === 'short_answer' && (
                      <div className="flex flex-wrap gap-4 text-[11px]">
                        {result.matchedCriteria.length > 0 && (
                          <div className="text-emerald-400">
                            <strong>Met:</strong> {result.matchedCriteria.join('; ')}
                          </div>
                        )}
                        {result.missingCriteria.length > 0 && (
                          <div className="text-[#FFC107]">
                            <strong>Missing:</strong> {result.missingCriteria.join('; ')}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
