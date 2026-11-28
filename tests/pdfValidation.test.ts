import assert from 'node:assert/strict';
import test from 'node:test';
import {
  hasPdfMagicHeader,
  MAX_PDF_BYTES,
  validatePdfFileMetadata,
} from '../src/services/pdfValidation.ts';

test('validatePdfFileMetadata enforces PDF type, non-empty size, and 50MB limit', () => {
  assert.equal(
    validatePdfFileMetadata({ name: 'notes.pdf', size: 1024 * 500, type: 'application/pdf' }).valid,
    true
  );

  const wrongExt = validatePdfFileMetadata({
    name: 'notes.docx',
    size: 1024,
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
  assert.equal(wrongExt.valid, false);

  const emptyFile = validatePdfFileMetadata({
    name: 'empty.pdf',
    size: 0,
    type: 'application/pdf',
  });
  assert.equal(emptyFile.valid, false);

  const oversized = validatePdfFileMetadata({
    name: 'huge.pdf',
    size: MAX_PDF_BYTES + 1,
    type: 'application/pdf',
  });
  assert.equal(oversized.valid, false);
});

test('hasPdfMagicHeader distinguishes real PDF headers from disguised files', () => {
  const realPdf = new TextEncoder().encode('%PDF-1.7\n1 0 obj');
  assert.equal(hasPdfMagicHeader(realPdf), true);

  const fakePdf = new TextEncoder().encode('MZ\x90\x00This is not a PDF');
  assert.equal(hasPdfMagicHeader(fakePdf), false);

  const tooShort = new Uint8Array([0x25, 0x50]);
  assert.equal(hasPdfMagicHeader(tooShort), false);
});
