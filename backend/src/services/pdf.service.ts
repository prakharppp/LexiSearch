import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { env } from '../config/env.js';
import { BadRequestError, ServiceUnavailableError } from '../utils/errors.js';
import type { RawExtractedPage } from './chunking.service.js';

export interface PdfExtractionResult {
  pageCount: number;
  pages: RawExtractedPage[];
  extractor: 'pdfjs-node' | 'python-pypdf-service';
  fileHash: string;
}

const PDF_MAGIC_HEADER = Buffer.from('%PDF-');

export function assertValidPdfBuffer(buffer: Buffer): void {
  if (!buffer || buffer.length < 16) {
    throw new BadRequestError('Uploaded file is empty or too small to be a valid PDF');
  }
  const headerIndex = buffer.subarray(0, 1024).indexOf(PDF_MAGIC_HEADER);
  if (headerIndex === -1) {
    throw new BadRequestError('Uploaded file does not have a valid PDF signature (%PDF-)');
  }
}

export function sha256Buffer(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

interface TextItemLike {
  str?: string;
  hasEOL?: boolean;
  transform?: number[];
}

function reconstructPageText(items: TextItemLike[]): string {
  const lines: string[] = [];
  let currentLine = '';
  let lastY: number | null = null;

  for (const item of items) {
    const str = item.str ?? '';
    const y = Array.isArray(item.transform) && item.transform.length >= 6 ? item.transform[5] : null;

    if (lastY !== null && y !== null && Math.abs(y - lastY) > 3) {
      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }
      currentLine = '';
    }

    if (str) {
      currentLine += currentLine && !currentLine.endsWith(' ') && !str.startsWith(' ') ? ` ${str}` : str;
    }

    if (item.hasEOL) {
      if (currentLine.trim()) {
        lines.push(currentLine.trim());
      }
      currentLine = '';
    }

    if (y !== null) {
      lastY = y;
    }
  }

  if (currentLine.trim()) {
    lines.push(currentLine.trim());
  }

  return lines.join('\n');
}

async function extractWithPdfJs(buffer: Buffer): Promise<{ pageCount: number; pages: RawExtractedPage[] }> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    verbosity: 0
  });

  const pdfDoc = await loadingTask.promise;
  try {
    const pages: RawExtractedPage[] = [];
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      const page = await pdfDoc.getPage(pageNum);
      const textContent = await page.getTextContent();
      const pageText = reconstructPageText(textContent.items as TextItemLike[]);
      pages.push({
        pageNumber: pageNum,
        rawText: pageText
      });
    }
    return { pageCount: pdfDoc.numPages, pages };
  } finally {
    await loadingTask.destroy();
  }
}

async function extractWithPythonService(
  buffer: Buffer,
  filename: string
): Promise<{ pageCount: number; pages: RawExtractedPage[] }> {
  const form = new FormData();
  form.append('file', new Blob([new Uint8Array(buffer)], { type: 'application/pdf' }), filename);

  let response: Response;
  try {
    response = await fetch(`${env.pdfProcessorUrl.replace(/\/$/, '')}/extract`, {
      method: 'POST',
      body: form
    });
  } catch (err) {
    throw new ServiceUnavailableError('Python PDF processor service is unreachable', {
      reason: err instanceof Error ? err.message : String(err)
    });
  }

  if (!response.ok) {
    throw new ServiceUnavailableError(`Python PDF processor failed with status ${response.status}`);
  }

  const data = (await response.json()) as {
    pageCount: number;
    pages: Array<{ pageNumber: number; text: string }>;
  };

  return {
    pageCount: data.pageCount,
    pages: data.pages.map((p) => ({ pageNumber: p.pageNumber, rawText: p.text }))
  };
}

export async function extractPdfFromBuffer(
  buffer: Buffer,
  filename = 'document.pdf'
): Promise<PdfExtractionResult> {
  assertValidPdfBuffer(buffer);
  const fileHash = sha256Buffer(buffer);

  if (env.pdfProcessorMode === 'python-service') {
    const result = await extractWithPythonService(buffer, filename);
    return {
      ...result,
      extractor: 'python-pypdf-service',
      fileHash
    };
  }

  const result = await extractWithPdfJs(buffer);
  return {
    ...result,
    extractor: 'pdfjs-node',
    fileHash
  };
}

export async function extractPdfFromFile(filePath: string, filename?: string): Promise<PdfExtractionResult> {
  const buffer = await fs.readFile(filePath);
  return extractPdfFromBuffer(buffer, filename);
}
