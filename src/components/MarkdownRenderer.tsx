import { Check, Copy } from 'lucide-react';
import { Fragment, memo, useState, type ReactNode } from 'react';

interface MarkdownRendererProps {
  content: string;
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard errors if blocked
    }
  }

  return (
    <div className="my-3 rounded-lg overflow-hidden border border-[#383838] bg-[#141414]">
      <div className="px-3 py-1.5 bg-[#1E1E1E] border-b border-[#383838] flex items-center justify-between gap-2">
        <span className="text-[11px] font-mono uppercase tracking-wider text-[#AEB4BC]">
          {language || 'code'}
        </span>
        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1 text-[11px] font-medium text-[#AEB4BC] hover:text-[#FFC107] transition-colors"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="p-3.5 overflow-x-auto text-xs leading-relaxed font-mono text-[#F5F5F5]">
        <code>{code}</code>
      </pre>
    </div>
  );
}

function renderInline(text: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  // Match inline `code`, **bold**, and *italic*
  const regex = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(
        <Fragment key={`t-${key++}`}>{text.slice(lastIndex, match.index)}</Fragment>
      );
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      tokens.push(
        <code
          key={`c-${key++}`}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-[#181818] border border-[#383838] text-[#FFC107] font-mono text-[0.85em]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      tokens.push(
        <strong key={`b-${key++}`} className="font-semibold text-[#F5F5F5]">
          {renderInline(token.slice(2, -2))}
        </strong>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      tokens.push(
        <em key={`i-${key++}`} className="italic text-[#E2E4E8]">
          {renderInline(token.slice(1, -1))}
        </em>
      );
    }
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(<Fragment key={`t-${key++}`}>{text.slice(lastIndex)}</Fragment>);
  }

  return tokens;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  return /^\|?(\s*:?-+:?\s*\|)+\s*:?-+:?\s*\|?$/.test(trimmed);
}

function splitTableRow(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith('|')) trimmed = trimmed.slice(1);
  if (trimmed.endsWith('|')) trimmed = trimmed.slice(0, -1);
  return trimmed.split('|').map((cell) => cell.trim());
}

function renderMarkdownBlocks(segment: string, keyPrefix: string): ReactNode[] {
  const lines = segment.split('\n');
  const blocks: ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(<hr key={`${keyPrefix}-hr-${blockKey++}`} className="my-3 border-[#383838]" />);
      i++;
      continue;
    }

    // Headings
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      const cls =
        level === 1
          ? 'text-[17px] font-bold tracking-tight text-[#FFC107] font-display mt-3.5 mb-1.5'
          : level === 2
            ? 'text-[15px] font-semibold tracking-tight text-[#F5F5F5] font-display mt-3 mb-1.5'
            : 'text-sm font-semibold text-[#8AB4F8] font-secondary mt-2.5 mb-1';
      blocks.push(
        <div key={`${keyPrefix}-h-${blockKey++}`} className={cls}>
          {renderInline(headingText)}
        </div>
      );
      i++;
      continue;
    }

    // Markdown table
    if (
      trimmed.includes('|') &&
      i + 1 < lines.length &&
      isTableSeparator(lines[i + 1])
    ) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().includes('|')) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      blocks.push(
        <div
          key={`${keyPrefix}-tbl-${blockKey++}`}
          className="my-3 overflow-x-auto rounded-lg border border-[#383838]"
        >
          <table className="w-full text-left text-xs font-body border-collapse">
            <thead className="bg-[#1E1E1E] text-[#FFC107]">
              <tr>
                {headers.map((h, idx) => (
                  <th key={idx} className="px-3 py-2 font-semibold font-secondary border-b border-[#383838]">
                    {renderInline(h)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#323232] bg-[#181818]">
              {rows.map((row, rIdx) => (
                <tr key={rIdx}>
                  {headers.map((_, cIdx) => (
                    <td key={cIdx} className="px-3 py-2 text-[#E2E4E8] align-top">
                      {renderInline(row[cIdx] ?? '')}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i++;
      }
      blocks.push(
        <blockquote
          key={`${keyPrefix}-q-${blockKey++}`}
          className="my-2 px-3 py-2 rounded-lg bg-[#181818] border border-[#383838] text-[#AEB4BC] italic text-xs font-body leading-relaxed"
        >
          {quoteLines.map((ql, idx) => (
            <div key={idx}>{renderInline(ql)}</div>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*[-*+]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`${keyPrefix}-ul-${blockKey++}`} className="my-2 pl-5 list-disc space-y-1.5 text-sm font-body">
          {items.map((item, idx) => (
            <li key={idx} className="text-[#E2E4E8] leading-[1.65]">
              {renderInline(item)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\s*\d+[.)]\s+/.test(lines[i])) {
        items.push(lines[i].replace(/^\s*\d+[.)]\s+/, ''));
        i++;
      }
      blocks.push(
        <ol key={`${keyPrefix}-ol-${blockKey++}`} className="my-2 pl-5 list-decimal space-y-1.5 text-sm font-body">
          {items.map((item, idx) => (
            <li key={idx} className="text-[#E2E4E8] leading-[1.65]">
              {renderInline(item)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (gather consecutive non-special lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,4})\s+/.test(lines[i].trim()) &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+[.)]\s+/.test(lines[i]) &&
      !lines[i].trim().startsWith('>') &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim()) &&
      !(lines[i].trim().includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1]))
    ) {
      paraLines.push(lines[i]);
      i++;
    }

    if (paraLines.length > 0) {
      blocks.push(
        <p key={`${keyPrefix}-p-${blockKey++}`} className="my-1.5 text-sm font-body leading-[1.65] text-[#F5F5F5]">
          {paraLines.map((pl, idx) => (
            <Fragment key={idx}>
              {idx > 0 ? <br /> : null}
              {renderInline(pl)}
            </Fragment>
          ))}
        </p>
      );
    } else {
      // Fallback advance to prevent infinite loop
      i++;
    }
  }

  return blocks;
}

export const MarkdownRenderer = memo(function MarkdownRenderer({
  content,
}: MarkdownRendererProps) {
  // Split fenced code blocks first (```lang\n...\n```)
  const fenceRegex = /```([a-zA-Z0-9_+\-#.]*)\n?([\s\S]*?)```/g;
  const segments: Array<{ kind: 'text' | 'code'; content: string; language?: string }> = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = fenceRegex.exec(content)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ kind: 'text', content: content.slice(lastIndex, match.index) });
    }
    segments.push({
      kind: 'code',
      language: match[1] || 'code',
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = fenceRegex.lastIndex;
  }

  if (lastIndex < content.length) {
    segments.push({ kind: 'text', content: content.slice(lastIndex) });
  }

  return (
    <div className="space-y-1 break-words">
      {segments.map((seg, idx) =>
        seg.kind === 'code' ? (
          <CodeBlock key={`cb-${idx}`} language={seg.language || 'code'} code={seg.content} />
        ) : (
          <Fragment key={`txt-${idx}`}>
            {renderMarkdownBlocks(seg.content, `seg-${idx}`)}
          </Fragment>
        )
      )}
    </div>
  );
});
