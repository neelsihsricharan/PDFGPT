import * as pdfjsLib from 'pdfjs-dist/legacy/build/pdf.mjs';

export interface ExtractedPage {
  pageNumber: number;
  text: string;
}

export interface TextChunk {
  chunkIndex: number;
  pageNumber: number;
  chunkText: string;
  tokenCount: number;
}

export function cleanExtractedText(raw: string): string {
  return raw
    .replace(/\u0000/g, '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export async function extractPdfPages(buffer: Buffer): Promise<ExtractedPage[]> {
  if (!buffer || buffer.length === 0) {
    throw new Error('Uploaded file is empty.');
  }

  const header = buffer.subarray(0, 5).toString('ascii');
  if (!header.startsWith('%PDF-')) {
    throw new Error('Invalid PDF file signature.');
  }

  let pdfDoc;
  try {
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(buffer),
      useSystemFonts: true,
      verbosity: 0,
    });
    pdfDoc = await loadingTask.promise;
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unable to parse PDF';
    throw new Error(`Unreadable or corrupted PDF file: ${message}`);
  }

  const pages: ExtractedPage[] = [];
  const totalPages = pdfDoc.numPages;

  for (let pageNumber = 1; pageNumber <= totalPages; pageNumber += 1) {
    const page = await pdfDoc.getPage(pageNumber);
    const textContent = await page.getTextContent();
    const parts: string[] = [];
    for (const item of textContent.items) {
      if ('str' in item && typeof item.str === 'string') {
        parts.push(item.str);
        if ('hasEOL' in item && item.hasEOL) {
          parts.push('\n');
        }
      }
    }
    const cleaned = cleanExtractedText(parts.join(' '));
    if (cleaned.length > 0) {
      pages.push({ pageNumber, text: cleaned });
    }
  }

  if (typeof pdfDoc.cleanup === 'function') {
    await pdfDoc.cleanup();
  }

  if (pages.length === 0) {
    throw new Error(
      'Uploaded PDF contains no extractable text (it may be empty or scanned without selectable text).',
    );
  }

  return pages;
}

export function estimateTokenCount(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean);
  return Math.max(1, Math.ceil(words.length * 1.25));
}

export function chunkExtractedPages(
  pages: ExtractedPage[],
  targetTokens = 500,
  overlapTokens = 80,
): TextChunk[] {
  const chunks: TextChunk[] = [];
  let globalIndex = 0;

  const targetWords = Math.max(80, Math.floor(targetTokens / 1.25));
  const overlapWords = Math.max(15, Math.floor(overlapTokens / 1.25));
  const stepWords = Math.max(30, targetWords - overlapWords);

  for (const page of pages) {
    const words = page.text.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) continue;

    if (words.length <= targetWords) {
      const text = words.join(' ');
      chunks.push({
        chunkIndex: globalIndex++,
        pageNumber: page.pageNumber,
        chunkText: text,
        tokenCount: estimateTokenCount(text),
      });
      continue;
    }

    for (let start = 0; start < words.length; start += stepWords) {
      const slice = words.slice(start, start + targetWords);
      if (slice.length === 0) break;
      const text = slice.join(' ');
      chunks.push({
        chunkIndex: globalIndex++,
        pageNumber: page.pageNumber,
        chunkText: text,
        tokenCount: estimateTokenCount(text),
      });
      if (start + targetWords >= words.length) {
        break;
      }
    }
  }

  return chunks;
}
