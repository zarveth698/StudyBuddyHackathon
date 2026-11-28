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
        <h2 className="text-lg font-semibold text-slate-900 font-display">
          Important Topics &amp; Exam Prep
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Key topics, definitions, formulas, and high-yield points organized for revision
        </p>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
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
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative sm:w-56">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search topics..."
            aria-label="Search important topics"
            className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-violet-600"
          />
        </div>
      </div>

      {document.importantTopics.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center space-y-2">
          <BookmarkCheck className="w-7 h-7 text-slate-400 mx-auto" />
          <div className="text-sm font-semibold text-slate-900">No exam topics extracted yet</div>
          <p className="text-xs text-slate-500">
            Run Document Analysis in the Analysis tab to extract topics, formulas, and definitions.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-xs text-slate-500">
          No items match your current filter.
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {filtered.map((item) => (
            <div key={item.id} className="p-4 space-y-2">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className="text-xs text-slate-500">
                    {categoryLabels[item.category]} · {item.chapter}
                    {item.examPriority === 'high' ? ' · High Yield' : ''}
                  </div>
                  <h3 className="text-sm font-semibold text-slate-900">{item.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => onJumpToPage(item.pageRef)}
                  className="text-xs font-mono tabular-nums text-[#6D28D9] hover:underline whitespace-nowrap shrink-0"
                >
                  Page {item.pageRef}
                </button>
              </div>
              <p
                className={`text-sm leading-relaxed ${
                  item.category === 'formula'
                    ? 'font-mono text-xs bg-slate-50 border border-slate-200 rounded-lg p-3 text-slate-900'
                    : 'text-slate-700'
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
