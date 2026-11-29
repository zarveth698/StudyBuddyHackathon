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
import { sanitizeUserFacingError } from '../services/authValidation.ts';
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
      (err) => setErrorMsg(sanitizeUserFacingError(err.message, 'Unable to load flashcards.'))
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
      setErrorMsg(
        sanitizeUserFacingError(
          err instanceof Error ? err.message : null,
          'Failed to generate flashcards.'
        )
      );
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
      setErrorMsg(
        sanitizeUserFacingError(
          err instanceof Error ? err.message : null,
          'Could not update card progress.'
        )
      );
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold font-display">
            <span className="text-brand-gradient">AI Flashcards</span>
          </h2>
          <p className="text-xs text-[#AEB4BC] mt-0.5 font-mono tabular-nums">
            {cards.length > 0
              ? `${masteredCount} of ${cards.length} mastered`
              : 'Generate interactive Q&A cards from this document'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleGenerate}
          disabled={generating || pages.length === 0}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 disabled:opacity-50 rounded-lg transition-all duration-200 whitespace-nowrap"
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
        <div className="p-3.5 rounded-lg border border-rose-500/30 bg-rose-500/10 text-xs text-rose-300 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {cards.length === 0 ? (
        <div className="bg-[#242424] border border-[#383838] rounded-xl p-8 text-center space-y-3">
          <Layers className="w-7 h-7 text-[#FF9800] mx-auto" />
          <div className="text-sm font-semibold text-[#F5F5F5]">No flashcards yet</div>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating || pages.length === 0}
            className="px-4 py-2 text-xs font-semibold text-[#121212] bg-brand-gradient hover:brightness-105 rounded-lg transition-all duration-200"
          >
            Generate Flashcards
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex items-center gap-1 p-1 bg-[#181818] rounded-lg border border-[#383838]">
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
                      ? 'bg-[#242424] text-[#FFC107]'
                      : 'text-[#AEB4BC] hover:text-[#F5F5F5]'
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
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F5F5F5] bg-[#242424] border border-[#383838] hover:border-[#FF9800]/50 hover:bg-[#2A2A2A] disabled:opacity-40 rounded-lg transition-colors"
            >
              <Shuffle className="w-3.5 h-3.5 text-[#8AB4F8]" />
              Shuffle
            </button>
          </div>

          {!activeCard ? (
            <div className="bg-[#242424] border border-[#383838] rounded-xl p-8 text-center text-xs text-[#AEB4BC]">
              No cards in this filter group.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between text-xs text-[#AEB4BC]">
                <span>
                  Card <strong className="font-mono tabular-nums text-[#F5F5F5]">{safeIndex + 1}</strong> of{' '}
                  <span className="font-mono tabular-nums">{deck.length}</span> · {activeCard.topic}
                </span>
                <button
                  type="button"
                  onClick={() => onJumpToPage(activeCard.pageRef)}
                  className="font-mono tabular-nums text-[#8AB4F8] hover:text-[#A8C7FA] hover:underline"
                >
                  Page {activeCard.pageRef}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                className="w-full perspective-1000 text-left focus:outline-none group"
                aria-label="Flip flashcard"
              >
                <div
                  className={`relative w-full min-h-[240px] transition-transform duration-300 preserve-3d ${
                    flipped ? 'rotate-y-180' : ''
                  }`}
                >
                  <div className="absolute inset-0 backface-hidden bg-[#242424] border border-[#383838] group-hover:border-[#FF9800]/50 rounded-xl p-6 flex flex-col justify-between transition-colors">
                    <div className="text-xs font-medium font-secondary text-[#AEB4BC]">
                      Question · Click card to reveal answer
                    </div>
                    <div className="text-base sm:text-lg font-semibold font-secondary text-[#F5F5F5] leading-relaxed text-center px-2">
                      {activeCard.front}
                    </div>
                    <div className="flex items-center justify-between text-xs font-body text-[#AEB4BC]">
                      <span className="capitalize">Status: {activeCard.masteryStatus}</span>
                      <span className="inline-flex items-center gap-1 font-secondary font-medium text-[#FFC107]">
                        <RotateCw className="w-3.5 h-3.5" />
                        Flip
                      </span>
                    </div>
                  </div>

                  <div className="absolute inset-0 backface-hidden rotate-y-180 bg-[#1E1E1E] text-[#F5F5F5] border border-[#FF9800]/40 rounded-xl p-6 flex flex-col justify-between">
                    <div className="text-xs font-medium font-secondary text-[#FFC107]">Answer</div>
                    <div className="text-sm sm:text-base font-body font-normal text-[#F5F5F5] leading-[1.65] text-center px-2">
                      {activeCard.back}
                    </div>
                    <div className="flex items-center justify-between text-xs font-body text-[#AEB4BC]">
                      <span>{activeCard.topic}</span>
                      <span className="inline-flex items-center gap-1 font-secondary font-medium text-[#8AB4F8]">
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
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#F5F5F5] bg-[#242424] border border-[#383838] hover:bg-[#2A2A2A] disabled:opacity-40 rounded-lg transition-colors"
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
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-[#F5F5F5] bg-[#242424] border border-[#383838] hover:bg-[#2A2A2A] disabled:opacity-40 rounded-lg transition-colors"
                  >
                    Next
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleMark('learning')}
                    className="px-3.5 py-2 text-xs font-semibold text-[#FFC107] bg-[#FFC107]/10 border border-[#FFC107]/30 hover:bg-[#FFC107]/20 rounded-lg transition-colors"
                  >
                    Needs Review
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleMark('mastered')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-emerald-300 bg-emerald-500/15 border border-emerald-500/30 hover:bg-emerald-500/25 rounded-lg transition-colors"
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
