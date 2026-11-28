export const MAX_PDF_BYTES = 50 * 1024 * 1024; // 50 MiB
export const MAX_PDF_PAGES = 500;

export interface PdfValidationResult {
  valid: boolean;
  error?: string;
}

export function validatePdfFileMetadata(file: {
  name: string;
  size: number;
  type: string;
}): PdfValidationResult {
  const lowerName = file.name.toLowerCase();
  const isPdfExt = lowerName.endsWith('.pdf');
  const isPdfMime = file.type === 'application/pdf' || file.type === '';

  if (!isPdfExt || !isPdfMime) {
    return {
      valid: false,
      error: 'Unsupported file format. Please select a valid .pdf document.',
    };
  }
  if (file.size <= 0) {
    return {
      valid: false,
      error: 'The selected PDF file is empty (0 bytes).',
    };
  }
  if (file.size > MAX_PDF_BYTES) {
    const mb = (file.size / (1024 * 1024)).toFixed(1);
    return {
      valid: false,
      error: `File size (${mb} MB) exceeds the 50 MB limit. Please upload a smaller or split PDF.`,
    };
  }
  return { valid: true };
}

export function hasPdfMagicHeader(bytes: Uint8Array): boolean {
  if (bytes.length < 5) return false;
  const slice = bytes.subarray(0, Math.min(bytes.length, 1024));
  const header = new TextDecoder('ascii').decode(slice);
  return header.includes('%PDF-');
}
