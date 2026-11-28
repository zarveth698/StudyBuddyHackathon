import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildPageContext,
  chunkPagesForMapReduce,
  extractCitationsFromAnswer,
  isRefusalResponse,
  validateCitations,
  type ExtractedPageInput,
} from '../server/retrieval.ts';

function makeLargeTextbook(numPages = 120): ExtractedPageInput[] {
  const pages: ExtractedPageInput[] = [];
  for (let p = 1; p <= numPages; p++) {
    if (p === 1) {
      pages.push({
        pageNumber: 1,
        text: 'Table of Contents. Chapter 1 Introduction. Chapter 5 Thermodynamics. Chapter 9 Quantum Mechanics.',
        headings: ['Table of Contents'],
      });
    } else if (p === 64) {
      pages.push({
        pageNumber: 64,
        text: 'Entropy and the Second Law of Thermodynamics. Heat engines cannot achieve 100% thermal efficiency because entropy increases in irreversible processes. '.repeat(
          10
        ),
        headings: ['Second Law of Thermodynamics'],
      });
    } else if (p === 65) {
      pages.push({
        pageNumber: 65,
        text: 'Carnot cycle derivation and Gibbs free energy delta G equals delta H minus T delta S. '.repeat(
          8
        ),
        headings: ['Carnot Cycle'],
      });
    } else {
      pages.push({
        pageNumber: p,
        text: `General biology and chemistry background material for lecture module ${p}. `.repeat(
          18
        ),
        headings: [`Module ${p}`],
      });
    }
  }
  return pages;
}

test('buildPageContext retrieves relevant pages + neighbor context on large PDFs', () => {
  const textbook = makeLargeTextbook(120);
  const result = buildPageContext(
    textbook,
    'Explain entropy and the Second Law of Thermodynamics',
    18000
  );

  assert.equal(result.mode, 'retrieved');
  assert.equal(result.totalPages, 120);
  assert.ok(result.includedPages.has(64), 'Should retrieve exact match page 64');
  assert.ok(
    result.includedPages.has(63) || result.includedPages.has(65),
    'Should expand adjacent neighbor pages'
  );
  assert.ok(result.contextText.includes('[Page 64]'));
});

test('chunkPagesForMapReduce splits large textbooks cleanly without dropping pages', () => {
  const textbook = makeLargeTextbook(80);
  const chunks = chunkPagesForMapReduce(textbook, 12000);
  assert.ok(chunks.length > 1);
  const flattenedCount = chunks.reduce((sum, c) => sum + c.length, 0);
  assert.equal(flattenedCount, 80);
});

test('validateCitations and extractCitationsFromAnswer filter out invalid or unretrieved pages', () => {
  const allowed = new Set([1, 63, 64, 65]);
  const extracted = extractCitationsFromAnswer(
    'According to [Page 64] and [Page 65], entropy rises. Ignore [Page 999] and [Page 12].',
    120,
    allowed
  );
  assert.deepEqual(
    extracted.map((c) => c.page),
    [64, 65]
  );

  const sanitized = validateCitations(
    [
      { page: 0, excerpt: 'bad' },
      { page: 150, excerpt: 'out of range' },
      { page: 64, excerpt: 'Entropy increases' },
      { page: 64, excerpt: 'Duplicate' },
    ],
    120,
    allowed
  );
  assert.equal(sanitized.length, 1);
  assert.equal(sanitized[0].page, 64);
});

test('isRefusalResponse detects unsupported-question refusals', () => {
  assert.equal(
    isRefusalResponse('This information was not found in the uploaded document.'),
    true
  );
  assert.equal(
    isRefusalResponse('According to [Page 64], entropy always increases.'),
    false
  );
});
