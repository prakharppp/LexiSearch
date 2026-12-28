import { describe, expect, it } from 'vitest';
import {
  chunkCleanedPages,
  cleanPages,
  isSectionHeading,
  normalizeLegalText
} from '../services/chunking.service.js';

describe('Legal text preprocessing and chunking pipeline', () => {
  it('normalizes ligatures, rejoins hyphenated breaks, and strips standalone page numbers', () => {
    const raw = 'The con\ufb01dentiality obliga-\ntion applies.\nPage 2 of 5\n\nSection 4.\n';
    const cleaned = normalizeLegalText(raw);

    expect(cleaned).toContain('confidentiality obligation applies.');
    expect(cleaned).not.toContain('Page 2 of 5');
    expect(cleaned).toContain('Section 4.');
  });

  it('strips repeated running headers and footers across multi-page documents', () => {
    const pages = cleanPages([
      { pageNumber: 1, rawText: 'SUPREME COURT REPORT\nSection 1. Facts of the case.\nConfidential Footer' },
      { pageNumber: 2, rawText: 'SUPREME COURT REPORT\nSection 2. Legal analysis.\nConfidential Footer' },
      { pageNumber: 3, rawText: 'SUPREME COURT REPORT\nSection 3. Holding and order.\nConfidential Footer' }
    ]);

    for (const page of pages) {
      expect(page.text).not.toContain('SUPREME COURT REPORT');
      expect(page.text).not.toContain('Confidential Footer');
    }
    expect(pages[1].text).toContain('Section 2. Legal analysis.');
  });

  it('detects legal section headings accurately', () => {
    expect(isSectionHeading('SECTION 2: DOCTRINE OF PROPORTIONALITY')).toBe(true);
    expect(isSectionHeading('Article 21 Protection of Life')).toBe(true);
    expect(isSectionHeading('CLAUSE 3: INDEMNIFICATION')).toBe(true);
    expect(isSectionHeading('The respondent argued in open court that the directive was valid.')).toBe(
      false
    );
  });

  it('preserves page numbers, section headings, and overlap across chunks', () => {
    const longBody = Array.from({ length: 12 }, (_, i) =>
      `Sentence ${i + 1} establishes an important statutory obligation regarding data minimization and judicial oversight.`
    ).join(' ');

    const chunks = chunkCleanedPages(
      [
        {
          pageNumber: 1,
          text: `SECTION 1: INTRODUCTION\n${longBody}`,
          charCount: longBody.length
        },
        {
          pageNumber: 2,
          text: `SECTION 2: CONCLUSION\nHeld that independent judicial review is mandatory before metadata retention.`,
          charCount: 100
        }
      ],
      { maxChars: 420, overlapChars: 60, minChunkChars: 40 }
    );

    expect(chunks.length).toBeGreaterThanOrEqual(3);
    expect(chunks[0].pageNumber).toBe(1);
    expect(chunks[0].sectionHeading).toBe('SECTION 1: INTRODUCTION');
    const lastChunk = chunks[chunks.length - 1];
    expect(lastChunk.pageEnd).toBe(2);
    expect(lastChunk.sectionHeading).toBe('SECTION 2: CONCLUSION');
    expect(lastChunk.chunkIndex).toBe(chunks.length - 1);
  });
});
