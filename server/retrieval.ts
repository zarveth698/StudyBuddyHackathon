export interface ExtractedPageInput {
  pageNumber: number;
  text: string;
  headings?: string[];
}

export interface CitationRefInput {
  page: number;
  excerpt: string;
}

export interface RetrievalResult {
  contextText: string;
  includedPages: Set<number>;
  mode: 'full' | 'retrieved';
  totalPages: number;
}

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'for', 'from', 'has', 'he',
  'in', 'is', 'it', 'its', 'of', 'on', 'or', 'that', 'the', 'to', 'was', 'were',
  'will', 'with', 'what', 'which', 'who', 'whom', 'whose', 'when', 'where', 'why',
  'how', 'can', 'could', 'would', 'should', 'do', 'does', 'did', 'this', 'these',
  'those', 'about', 'into', 'over', 'after', 'before', 'between', 'explain',
  'describe', 'tell', 'summarize', 'document', 'pdf', 'page', 'pages', 'chapter',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOP_WORDS.has(token));
}

export function buildBigrams(tokens: string[]): string[] {
  const bigrams: string[] = [];
  for (let i = 0; i < tokens.length - 1; i++) {
    bigrams.push(`${tokens[i]}_${tokens[i + 1]}`);
  }
  return bigrams;
}

export function normalizePages(pages: ExtractedPageInput[]): ExtractedPageInput[] {
  return [...pages]
    .filter((p) => Number.isInteger(p.pageNumber) && p.pageNumber >= 1 && typeof p.text === 'string')
    .sort((a, b) => a.pageNumber - b.pageNumber)
    .map((p) => ({
      pageNumber: p.pageNumber,
      text: p.text.trim(),
      headings: Array.isArray(p.headings) ? p.headings : [],
    }));
}

export function buildPageContext(
  rawPages: ExtractedPageInput[],
  query = '',
  maxChars = 75000
): RetrievalResult {
  const pages = normalizePages(rawPages);
  const totalPages = pages.length;

  const formattedPages = pages.map((p) => ({
    pageNumber: p.pageNumber,
    block: `[Page ${p.pageNumber}]\n${p.text}`,
    page: p,
  }));

  const fullCharCount = formattedPages.reduce((sum, item) => sum + item.block.length + 2, 0);
  if (fullCharCount <= maxChars) {
    return {
      contextText: formattedPages.map((f) => f.block).join('\n\n'),
      includedPages: new Set(pages.map((p) => p.pageNumber)),
      mode: 'full',
      totalPages,
    };
  }

  // Hybrid BM25-inspired term + bigram + heading retrieval for large PDFs
  const queryTokens = tokenize(query);
  const queryBigrams = new Set(buildBigrams(queryTokens));

  const docFreq = new Map<string, number>();
  const pageTokenSets = pages.map((p) => {
    const tokens = tokenize(p.text);
    const unique = new Set(tokens);
    for (const t of unique) {
      docFreq.set(t, (docFreq.get(t) ?? 0) + 1);
    }
    return {
      tokens,
      unique,
      bigrams: new Set(buildBigrams(tokens)),
      headingTokens: new Set(tokenize((p.headings ?? []).join(' '))),
    };
  });

  const avgLen =
    pageTokenSets.reduce((sum, s) => sum + s.tokens.length, 0) / Math.max(1, pages.length);
  const k1 = 1.4;
  const b = 0.7;

  const scored = pages.map((p, idx) => {
    const info = pageTokenSets[idx];
    let score = 0;

    if (queryTokens.length === 0) {
      // Even spread sampling when no specific query is provided
      score = p.pageNumber <= 3 ? 5 : 1 / (1 + Math.abs(idx - pages.length / 2));
    } else {
      const termCounts = new Map<string, number>();
      for (const t of info.tokens) {
        termCounts.set(t, (termCounts.get(t) ?? 0) + 1);
      }

      for (const qt of queryTokens) {
        const tf = termCounts.get(qt) ?? 0;
        if (tf > 0) {
          const df = docFreq.get(qt) ?? 1;
          const idf = Math.log(1 + (pages.length - df + 0.5) / (df + 0.5));
          const denom = tf + k1 * (1 - b + b * (info.tokens.length / Math.max(1, avgLen)));
          score += idf * ((tf * (k1 + 1)) / denom);
        }
        if (info.headingTokens.has(qt)) {
          score += 2.5;
        }
      }

      for (const bg of queryBigrams) {
        if (info.bigrams.has(bg)) {
          score += 2.0;
        }
      }
    }

    return { pageNumber: p.pageNumber, idx, score };
  });

  const selectedIndices = new Set<number>();
  // Always keep page 1 (often title/TOC) if non-empty
  if (pages.length > 0) selectedIndices.add(0);

  const ranked = [...scored].sort((a, bScore) => bScore.score - a.score);
  for (const item of ranked) {
    if (item.score <= 0 && selectedIndices.size >= Math.min(8, pages.length)) break;
    selectedIndices.add(item.idx);
    // Neighbor expansion (p-1, p+1) for multi-page continuity
    if (item.idx - 1 >= 0) selectedIndices.add(item.idx - 1);
    if (item.idx + 1 < pages.length) selectedIndices.add(item.idx + 1);

    // Check total budget
    let currentLen = 0;
    for (const sIdx of selectedIndices) {
      currentLen += formattedPages[sIdx].block.length + 2;
    }
    if (currentLen >= maxChars * 0.9) break;
  }

  const orderedIndices = [...selectedIndices].sort((a, bIdx) => a - bIdx);
  const includedPages = new Set<number>();
  const blocks: string[] = [];
  let runningChars = 0;

  for (const idx of orderedIndices) {
    const item = formattedPages[idx];
    if (runningChars + item.block.length > maxChars && blocks.length > 0) {
      continue;
    }
    blocks.push(item.block.slice(0, maxChars));
    includedPages.add(item.pageNumber);
    runningChars += item.block.length + 2;
  }

  return {
    contextText: blocks.join('\n\n'),
    includedPages,
    mode: 'retrieved',
    totalPages,
  };
}

export function chunkPagesForMapReduce(
  rawPages: ExtractedPageInput[],
  maxChunkChars = 42000
): ExtractedPageInput[][] {
  const pages = normalizePages(rawPages);
  if (pages.length === 0) return [];

  const chunks: ExtractedPageInput[][] = [];
  let current: ExtractedPageInput[] = [];
  let currentChars = 0;

  for (const page of pages) {
    const len = page.text.length + 24;
    if (current.length > 0 && currentChars + len > maxChunkChars) {
      chunks.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(page);
    currentChars += len;
  }

  if (current.length > 0) {
    chunks.push(current);
  }
  return chunks;
}

export function validateCitations(
  citations: CitationRefInput[],
  totalPages: number,
  allowedPages?: Set<number>
): CitationRefInput[] {
  const seen = new Set<number>();
  const valid: CitationRefInput[] = [];

  for (const c of citations) {
    const pageNum = Math.round(Number(c.page));
    if (!Number.isFinite(pageNum) || pageNum < 1 || pageNum > totalPages) continue;
    if (allowedPages && allowedPages.size > 0 && !allowedPages.has(pageNum)) continue;
    if (seen.has(pageNum)) continue;
    seen.add(pageNum);
    valid.push({
      page: pageNum,
      excerpt: typeof c.excerpt === 'string' ? c.excerpt.trim().slice(0, 260) : '',
    });
  }

  return valid.sort((a, b) => a.page - b.page);
}

export function extractCitationsFromAnswer(
  answerText: string,
  totalPages: number,
  allowedPages?: Set<number>
): CitationRefInput[] {
  const matches = [...answerText.matchAll(/\[?Pages?\s+(\d+)(?:\s*[-–]\s*(\d+))?\]?/gi)];
  const raw: CitationRefInput[] = [];
  for (const match of matches) {
    const start = Number(match[1]);
    const end = match[2] ? Number(match[2]) : start;
    const boundedEnd = Math.min(end, start + 5);
    for (let p = start; p <= boundedEnd; p++) {
      raw.push({ page: p, excerpt: '' });
    }
  }
  return validateCitations(raw, totalPages, allowedPages);
}

export function isRefusalResponse(text: string): boolean {
  const lower = text.toLowerCase();
  return (
    lower.includes('not found in the uploaded document') ||
    lower.includes('not mentioned in the uploaded document') ||
    lower.includes('does not contain information') ||
    lower.includes('cannot be answered from the uploaded document') ||
    lower.includes('no information about this in the document')
  );
}
