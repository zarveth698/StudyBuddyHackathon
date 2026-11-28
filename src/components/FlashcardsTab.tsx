import {
  AlertCircle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Layers,
  Loader2,
  RotateCw,
  Shuffle,
  Sparkles,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  saveGeneratedFlashcards,
  subscribeFlashcards,
  updateFlashcardMastery,
} from '../services/firestoreSync.ts';
import { requestFlashcardsGeneration } from '../services/studyApi.ts';
import type { ExtractedPage, FlashcardItem, StudyDocument } from '../types.ts';

interface FlashcardsTabProps {
  uid: string;
  document: StudyDocument;
  pages: ExtractedPage[];
  onJumpToPage: (page: number) => void;
}

export function FlashcardsTab({
  uid,
  document,
  pages,
  onJumpToPage,
}: FlashcardsTabProps) {
  const [cards, setCards] = useState<FlashcardItem[]>([]);
  const [filter, setFilter] = useState<'all' | 'learning' | 'mastered'>('all');
  const [orderIds, setOrderIds] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const unsub = subscribeFlashcards(
      uid,
      document.id,
      (list) => {
        setCards(list);
        setOrderIds(list.map((c) => c.id));
      },
      (err) => setErrorMsg(err.message)
    );
    return () => unsub();
  }, [uid, document.id]);

  const deck = useMemo(() => {
    const byId = new Map(cards.map((c) => [c.id, c]));
    const ordered = orderIds.map((id) => byId.get(id)).filter((c): c is FlashcardItem => Boolean(c));
    const base = ordered.length === cards.length ? ordered : cards;
    if (filter === 'all') return base;
    if (filter === 'mastered') return base.filter((c) => c.masteryStatus === 'mastered');
    return base.filter((c) => c.masteryStatus !== 'mastered');
  }, [cards, orderIds, filter]);

  const safeIndex = Math.min(currentIndex, Math.max(0, deck.length - 1));
  const activeCard = deck[safeIndex] ?? null;

  const masteredCount = cards.filter((c) => c.masteryStatus === 'mastered').length;

  async function handleGenerate() {
    if (pages.length === 0) return;
    setGenerating(true);
    setErrorMsg(null);
    try {
      const res = await requestFlashcardsGeneration(document.title, pages, 12);
      await saveGeneratedFlashcards(uid, document.id, res.flashcards);
      setCurrentIndex(0);
      setFlipped(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to generate flashcards.');
    } finally {
      setGenerating(false);
    }
  }

  function handleShuffle() {
    const copy = [...deck.map((c) => c.id)];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    setOrderIds(copy);
    setCurrentIndex(0);
    setFlipped(false);
  }

  async function handleMark(status: 'learning' | 'mastered') {
    if (!activeCard) return;
    try {
      await updateFlashcardMastery(uid, document.id, activeCard.id, status);
      setFlipped(false);
      if (safeIndex < deck.length - 1) {
        setCurrentIndex(safeIndex + 1);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update card progress.');
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 font-display">
            AI Flashcards
          </h2>
          <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
            {cards.length > 0
              ? `${masteredCount} of ${cards.length} mastered`
              : 'Generate interactive Q&A cards from this document'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={generating || pages.length === 0}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#6D28D9] hover:bg-[#5B21B6] disabled:opacity-50 rounded-lg transition-colors whitespace-nowrap"
        >
          {generating ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Sparkles className="w-3.5 h-3.5" />
          )}
          {cards.length > 0 ? 'Add 12 More Cards' : 'Generate Flashcards'}
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {cards.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-3">
          <Layers className="w-7 h-7 text-slate-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-900">No flashcards created yet</div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Create an active-recall flashcard deck from your uploaded PDF and track mastery over time.
          </p>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating || pages.length === 0}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#6D28D9] hover:bg-[#5B21B6] rounded-lg"
          >
            Generate Flashcard Deck
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
              {(
                [
                  { id: 'all', label: `All (${cards.length})` },
                  { id: 'learning', label: `Needs Review (${cards.length - masteredCount})` },
                  { id: 'mastered', label: `Mastered (${masteredCount})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setFilter(tab.id);
                    setCurrentIndex(0);
                    setFlipped(false);
                  }}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    filter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={handleShuffle}
              disabled={deck.length < 2}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Shuffle
            </button>
          </div>

          {!activeCard ? (
            <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
              No cards in this filter group.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>
                  Card <strong className="font-mono tabular-nums text-slate-900">{safeIndex + 1}</strong> of{' '}
                  <span className="font-mono tabular-nums">{deck.length}</span> · {activeCard.topic}
                </span>
                <button
                  type="button"
                  onClick={() => onJumpToPage(activeCard.pageRef)}
                  className="font-mono tabular-nums text-[#6D28D9] hover:underline"
                >
                  Page {activeCard.pageRef}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="w-full perspective-1000 text-left focus:outline-none"
                aria-label="Flip flashcard"
              >
                <div
                  className={`relative w-full min-h-[240px] transition-transform duration-300 preserve-3d ${
                    flipped ? 'rotate-y-180' : ''
                  }`}
                >
                  <div className="absolute inset-0 backface-hidden bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between">
                    <div className="text-xs font-medium text-slate-400">
                      Question · Click card to reveal answer
                    </div>
                    <div className="text-base sm:text-lg font-semibold text-slate-900 leading-relaxed text-center px-2">
                      {activeCard.front}
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span className="capitalize">Status: {activeCard.masteryStatus}</span>
                      <span className="inline-flex items-center gap-1 text-[#6D28D9]">
                        <RotateCw className="w-3.5 h-3.5" />
                        Flip
                      </span>
                    </div>
                  </div>

                  <div className="absolute inset-0 backface-hidden rotate-y-180 bg-[#0B1528] text-white border border-slate-800 rounded-xl p-6 flex flex-col justify-between">
                    <div className="text-xs font-medium text-violet-300">Answer</div>
                    <div className="text-sm sm:text-base text-slate-100 leading-relaxed text-center px-2">
                      {activeCard.back}
                    </div>
                    <div className="flex items-center justify-between text-xs text-slate-400">
                      <span>{activeCard.topic}</span>
                      <span className="inline-flex items-center gap-1 text-violet-300">
                        <RotateCw className="w-3.5 h-3.5" />
                        Flip back
                      </span>
                    </div>
                  </div>
                </div>
              </button>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentIndex((i) => Math.max(0, i - 1));
                      setFlipped(false);
                    }}
                    disabled={safeIndex === 0}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg"
                  >
                    <ChevronLeft className="w-4 h-4" />
                    Prev
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCurrentIndex((i) => Math.min(deck.length - 1, i + 1));
                      setFlipped(false);
                    }}
                    disabled={safeIndex >= deck.length - 1}
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 disabled:opacity-40 rounded-lg"
                  >
                    Next
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleMark('learning')}
                    className="px-3.5 py-2 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 hover:bg-amber-100 rounded-lg transition-colors"
                  >
                    Needs Review
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleMark('mastered')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 rounded-lg transition-colors"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    Got It
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
