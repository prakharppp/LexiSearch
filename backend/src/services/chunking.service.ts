export interface RawExtractedPage {
  pageNumber: number;
  rawText: string;
}

export interface CleanedPage {
  pageNumber: number;
  text: string;
  charCount: number;
}

export interface LegalChunkDraft {
  chunkIndex: number;
  pageNumber: number;
  pageStart: number;
  pageEnd: number;
  sectionHeading?: string;
  text: string;
  tokenEstimate: number;
  charStart: number;
  charEnd: number;
}

export interface ChunkingOptions {
  maxChars?: number;
  overlapChars?: number;
  minChunkChars?: number;
}

const HEADING_PATTERNS: RegExp[] = [
  /^(?:SECTION|Section|ARTICLE|Article|CLAUSE|Clause|RULE|Rule|CHAPTER|Chapter|PART|Part|SCHEDULE|Schedule)\s+[A-Za-z0-9IVXLC().-]+(?:[:.\-\s]+.*)?$/,
  /^(?:[IVXLC]+\.|[0-9]{1,2}\.)\s+[A-Z][A-Za-z0-9\s,&()'/-]{3,90}$/,
  /^[A-Z][A-Z0-9\s,&()'/-]{4,80}$/
];

const LIGATURE_MAP: Array<[RegExp, string]> = [
  [/\uFB00/g, 'ff'],
  [/\uFB01/g, 'fi'],
  [/\uFB02/g, 'fl'],
  [/\uFB03/g, 'ffi'],
  [/\uFB04/g, 'ffl'],
  [/[\u2018\u2019]/g, "'"],
  [/[\u201C\u201D]/g, '"'],
  [/\u00A0/g, ' ']
];

export function normalizeLegalText(input: string): string {
  let text = input.replace(/\r\n?/g, '\n');

  for (const [pattern, replacement] of LIGATURE_MAP) {
    text = text.replace(pattern, replacement);
  }

  // Rejoin words broken across line endings by soft/hard hyphenation
  text = text.replace(/([A-Za-z])-\n([a-z])/g, '$1$2');

  // Remove standalone page number markers like "Page 3 of 12" or "- 4 -"
  const lines = text
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => {
      if (!line) return true;
      if (/^(?:page\s*)?\d{1,4}(?:\s*(?:of|\/)\s*\d{1,4})?$/i.test(line)) return false;
      if (/^[-–—]\s*\d{1,4}\s*[-–—]$/.test(line)) return false;
      return true;
    });

  // Collapse 3+ consecutive newlines into double newlines (paragraph separator)
  return lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Strips lines that repeat verbatim at the top or bottom across pages (running headers/footers).
 */
export function cleanPages(rawPages: RawExtractedPage[]): CleanedPage[] {
  const normalized = rawPages.map((p) => ({
    pageNumber: p.pageNumber,
    lines: normalizeLegalText(p.rawText).split('\n')
  }));

  if (normalized.length >= 2) {
    const headerCounts = new Map<string, number>();
    const footerCounts = new Map<string, number>();

    for (const page of normalized) {
      const nonEmpty = page.lines.filter((l) => l.length > 0);
      if (nonEmpty.length === 0) continue;
      const first = nonEmpty[0];
      const last = nonEmpty[nonEmpty.length - 1];
      if (first.length <= 90) {
        headerCounts.set(first, (headerCounts.get(first) ?? 0) + 1);
      }
      if (last.length <= 90) {
        footerCounts.set(last, (footerCounts.get(last) ?? 0) + 1);
      }
    }

    const threshold =
      normalized.length === 2 ? 2 : Math.max(3, Math.ceil(normalized.length * 0.6));
    const repeatedHeaders = new Set(
      [...headerCounts.entries()].filter(([, count]) => count >= threshold).map(([line]) => line)
    );
    const repeatedFooters = new Set(
      [...footerCounts.entries()].filter(([, count]) => count >= threshold).map(([line]) => line)
    );

    for (const page of normalized) {
      const nonEmptyIndices = page.lines
        .map((line, idx) => ({ line, idx }))
        .filter((item) => item.line.length > 0);
      if (nonEmptyIndices.length > 0) {
        const firstItem = nonEmptyIndices[0];
        if (repeatedHeaders.has(firstItem.line)) {
          page.lines[firstItem.idx] = '';
        }
        const lastItem = nonEmptyIndices[nonEmptyIndices.length - 1];
        if (repeatedFooters.has(lastItem.line)) {
          page.lines[lastItem.idx] = '';
        }
      }
    }
  }

  return normalized.map((page) => {
    const text = page.lines
      .join('\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    return {
      pageNumber: page.pageNumber,
      text,
      charCount: text.length
    };
  });
}

export function isSectionHeading(line: string): boolean {
  const trimmed = line.trim();
  if (trimmed.length < 3 || trimmed.length > 120) return false;
  if (/[.;!?]$/.test(trimmed) && trimmed.length > 60) return false;
  return HEADING_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function estimateTokens(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words * 1.33));
}

interface TextSegment {
  pageNumber: number;
  sectionHeading?: string;
  text: string;
  startsNewSection: boolean;
  isOverlap?: boolean;
}

function splitLongParagraph(text: string, maxChars: number): string[] {
  if (text.length <= maxChars) return [text];

  const sentences = text.split(/(?<=[.!?])\s+(?=[A-Z0-9("'[])/);
  const parts: string[] = [];
  let current = '';

  for (const sentence of sentences) {
    if (sentence.length > maxChars) {
      if (current) {
        parts.push(current.trim());
        current = '';
      }
      for (let i = 0; i < sentence.length; i += maxChars) {
        parts.push(sentence.slice(i, i + maxChars).trim());
      }
      continue;
    }

    if ((current + ' ' + sentence).trim().length > maxChars) {
      if (current) parts.push(current.trim());
      current = sentence;
    } else {
      current = (current ? current + ' ' : '') + sentence;
    }
  }

  if (current.trim()) {
    parts.push(current.trim());
  }

  return parts;
}

export function chunkCleanedPages(
  pages: CleanedPage[],
  options: ChunkingOptions = {}
): LegalChunkDraft[] {
  const maxChars = options.maxChars ?? 1000;
  const overlapChars = options.overlapChars ?? 160;
  const minChunkChars = options.minChunkChars ?? 80;

  const segments: TextSegment[] = [];
  let activeHeading: string | undefined;

  for (const page of pages) {
    if (!page.text.trim()) continue;
    const rawBlocks = page.text.split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);

    for (const block of rawBlocks) {
      const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
      if (lines.length === 0) continue;

      if (lines.length === 1 && isSectionHeading(lines[0])) {
        activeHeading = lines[0];
        segments.push({
          pageNumber: page.pageNumber,
          sectionHeading: activeHeading,
          text: lines[0],
          startsNewSection: true
        });
        continue;
      }

      // Check if block begins with a heading line followed by body lines
      if (lines.length > 1 && isSectionHeading(lines[0])) {
        activeHeading = lines[0];
        const body = lines.slice(1).join(' ');
        const subs = splitLongParagraph(body, maxChars);
        subs.forEach((sub, subIdx) => {
          segments.push({
            pageNumber: page.pageNumber,
            sectionHeading: activeHeading,
            text: subIdx === 0 ? `${activeHeading}\n${sub}` : sub,
            startsNewSection: subIdx === 0
          });
        });
        continue;
      }

      const joined = lines.join(' ');
      for (const sub of splitLongParagraph(joined, maxChars)) {
        segments.push({
          pageNumber: page.pageNumber,
          sectionHeading: activeHeading,
          text: sub,
          startsNewSection: false
        });
      }
    }
  }

  const chunks: LegalChunkDraft[] = [];
  let bufferSegments: TextSegment[] = [];
  let bufferText = '';
  let globalOffset = 0;

  const flushBuffer = (keepOverlap: boolean) => {
    const trimmed = bufferText.trim();
    if (!trimmed) return;

    const nonOverlapSegments = bufferSegments.filter((s) => !s.isOverlap);
    const pageStart = (nonOverlapSegments[0] ?? bufferSegments[0]).pageNumber;
    const pageEnd = bufferSegments[bufferSegments.length - 1].pageNumber;
    const heading =
      (nonOverlapSegments.find((s) => s.sectionHeading) ?? bufferSegments[bufferSegments.length - 1])
        .sectionHeading;

    const charStart = globalOffset;
    const charEnd = charStart + trimmed.length;
    globalOffset = charEnd + 1;

    chunks.push({
      chunkIndex: chunks.length,
      pageNumber: pageStart,
      pageStart,
      pageEnd,
      sectionHeading: heading,
      text: trimmed,
      tokenEstimate: estimateTokens(trimmed),
      charStart,
      charEnd
    });

    if (keepOverlap && overlapChars > 0) {
      const tailText = trimmed.slice(Math.max(0, trimmed.length - overlapChars));
      const lastSeg = bufferSegments[bufferSegments.length - 1];
      bufferSegments = [
        {
          pageNumber: lastSeg.pageNumber,
          sectionHeading: lastSeg.sectionHeading,
          text: tailText,
          startsNewSection: false,
          isOverlap: true
        }
      ];
      bufferText = tailText;
    } else {
      bufferSegments = [];
      bufferText = '';
    }
  };

  for (const segment of segments) {
    // Start a clean chunk on major section heading transitions without bleeding overlap across sections
    if (segment.startsNewSection && bufferSegments.length > 0) {
      const hasRealContent = bufferSegments.some((s) => !s.isOverlap);
      if (hasRealContent && bufferText.trim().length >= minChunkChars) {
        flushBuffer(false);
      } else if (!hasRealContent) {
        bufferSegments = [];
        bufferText = '';
      }
    }

    const candidate = bufferText ? `${bufferText}\n\n${segment.text}` : segment.text;
    if (candidate.length > maxChars && bufferText.trim().length >= minChunkChars) {
      flushBuffer(true);
    }

    bufferSegments.push(segment);
    bufferText = bufferText ? `${bufferText}\n\n${segment.text}` : segment.text;
  }

  const hasTrailingRealContent = bufferSegments.some((s) => !s.isOverlap);
  if (bufferText.trim() && hasTrailingRealContent) {
    // Avoid emitting tiny standalone trailing fragment when it can attach cleanly to previous chunk
    if (chunks.length > 0 && bufferText.trim().length < minChunkChars) {
      const prev = chunks[chunks.length - 1];
      const merged = `${prev.text}\n\n${bufferText.trim()}`;
      prev.text = merged;
      prev.pageEnd = Math.max(prev.pageEnd, bufferSegments[bufferSegments.length - 1].pageNumber);
      prev.tokenEstimate = estimateTokens(merged);
      prev.charEnd = prev.charStart + merged.length;
    } else {
      flushBuffer(false);
    }
  }

  return chunks;
}
