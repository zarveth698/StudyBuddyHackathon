import { BookmarkCheck, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ImportantTopicItem, StudyDocument } from '../types.ts';

interface ImportantTopicsTabProps {
  document: StudyDocument;
  onJumpToPage: (page: number) => void;
}

type CategoryFilter = 'all' | 'topic' | 'definition' | 'formula' | 'key_point';

export function ImportantTopicsTab({ document, onJumpToPage }: ImportantTopicsTabProps) {
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return document.importantTopics.filter((item) => {
      if (category !== 'all' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.content.toLowerCase().includes(q) ||
        item.chapter.toLowerCase().includes(q)
      );
    });
  }, [document.importantTopics, category, search]);

  const counts = useMemo(() => {
    const map: Record<CategoryFilter, number> = {
      all: document.importantTopics.length,
      topic: 0,
      definition: 0,
      formula: 0,
      key_point: 0,
    };
    for (const item of document.importantTopics) {
      map[item.category] = (map[item.category] ?? 0) + 1;
    }
    return map;
  }, [document.importantTopics]);

  const categoryLabels: Record<ImportantTopicItem['category'], string> = {
    topic: 'Topic',
    definition: 'Definition',
    formula: 'Formula',
    key_point: 'Key Point',
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-semibold font-display">
          <span className="text-brand-gradient">Important Topics &amp; Exam Prep</span>
        </h2>
        <p className="text-xs text-[#AEB4BC] mt-0.5">
          Key topics, definitions, formulas, and high-yield points organized for revision
        </p>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#181818] rounded-lg border border-[#383838]">
          {(
            [
              { id: 'all', label: `All (${counts.all})` },
              { id: 'topic', label: `Topics (${counts.topic})` },
              { id: 'definition', label: `Definitions (${counts.definition})` },
              { id: 'formula', label: `Formulas (${counts.formula})` },
              { id: 'key_point', label: `Key Points (${counts.key_point})` },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setCategory(tab.id)}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                category === tab.id
                  ? 'bg-[#242424] text-[#FFC107]'
                  : 'text-[#AEB4BC] hover:text-[#F5F5F5]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative sm:w-56">
          <Search className="w-3.5 h-3.5 text-[#AEB4BC] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search topics..."
            aria-label="Search important topics"
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-[#181818] border border-[#383838] rounded-lg text-[#F5F5F5] placeholder:text-[#8E959E] focus:outline-none focus:border-[#8AB4F8]"
          />
        </div>
      </div>

      {document.importantTopics.length === 0 ? (
        <div className="bg-[#242424] border border-[#383838] rounded-xl p-8 text-center space-y-2">
          <BookmarkCheck className="w-7 h-7 text-[#FF9800] mx-auto" />
          <div className="text-sm font-semibold text-[#F5F5F5]">No exam topics extracted yet</div>
          <p className="text-xs text-[#AEB4BC]">
            Run Document Analysis in the Analysis tab to extract topics, formulas, and definitions.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-[#242424] border border-[#383838] rounded-xl p-8 text-center text-xs text-[#AEB4BC]">
          No items match your current filter.
        </div>
      ) : (
        <div className="bg-[#242424] border border-[#383838] rounded-xl divide-y divide-[#383838]">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="p-4 space-y-2 hover:bg-[#2A2A2A] transition-colors first:rounded-t-xl last:rounded-b-xl"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="text-xs text-[#AEB4BC]">
                    {categoryLabels[item.category]} · {item.chapter}
                    {item.examPriority === 'high' ? (
                      <span className="text-[#FFC107] font-secondary font-medium"> · High Yield</span>
                    ) : null}
                  </div>
                  <h3 className="text-sm font-semibold text-[#F5F5F5]">{item.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => onJumpToPage(item.pageRef)}
                  className="text-xs font-mono tabular-nums text-[#8AB4F8] hover:text-[#A8C7FA] hover:underline whitespace-nowrap shrink-0"
                >
                  Page {item.pageRef}
                </button>
              </div>
              <p
                className={`text-sm leading-[1.65] ${
                  item.category === 'formula'
                    ? 'font-mono text-xs bg-[#181818] border border-[#383838] rounded-lg p-3 text-[#FFC107]'
                    : 'font-body text-[#AEB4BC]'
                }`}
              >
                {item.content}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
