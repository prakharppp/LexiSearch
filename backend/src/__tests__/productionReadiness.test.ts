import { describe, expect, it } from 'vitest';
import {
  resolveThinkingLevel,
  withTimeout
} from '../services/gemini.service.js';
import { buildBaselineComparison } from '../services/intelligence.service.js';
import {
  resolveAccuratePageNumber,
  verifyCitationsAgainstRetrieved
} from '../services/rag.service.js';
import { GatewayTimeoutError } from '../utils/errors.js';

describe('Production-Readiness Regression Tests', () => {
  describe('Gemini latency & timeout controls', () => {
    it('downgrades minimal thinking_level to low for models that do not support minimal', () => {
      expect(resolveThinkingLevel('gemini-3.5-flash-lite', 'minimal')).toBe('minimal');
      expect(resolveThinkingLevel('gemini-3.1-flash-lite', 'minimal')).toBe('minimal');
      expect(resolveThinkingLevel('gemini-4-hydrogen', 'minimal')).toBe('low');
      expect(resolveThinkingLevel('gemini-helium', 'minimal')).toBe('low');
      expect(resolveThinkingLevel('gemini-helium', 'default')).toBeUndefined();
    });

    it('rejects hanging upstream promises with 504 GatewayTimeoutError', async () => {
      const never = new Promise<string>(() => {
        // intentionally never settles
      });
      await expect(withTimeout(never, 40, 'Test Gemini call')).rejects.toBeInstanceOf(
        GatewayTimeoutError
      );
    });
  });

  describe('RAG citation accuracy & complete excerpts', () => {
    it('preserves complete supporting quotations longer than 500 characters without truncation', () => {
      const longPassage =
        'Under Article 21 of the Constitution, informational privacy constitutes an intrinsic element of personal liberty. ' +
        'Any state action restricting informational privacy must satisfy a rigorous four-part proportionality standard: ' +
        '(a) the restriction must pursue a legitimate statutory aim; (b) there must be a rational nexus between the measure and the objective; ' +
        '(c) the measure must be necessary such that no less intrusive alternative achieves the same objective; and ' +
        '(d) adequate procedural safeguards must balance the severity of intrusion against the public interest. ' +
        'Blanket metadata retention for thirty-six months without individualized judicial oversight fails the necessity requirement and must be curtailed to 180 days.';

      expect(longPassage.length).toBeGreaterThan(550);

      const { verified, summary } = verifyCitationsAgainstRetrieved(
        [
          {
            citationId: 'C1',
            chunkId: 'chunk-long',
            documentId: 'doc-1',
            pageNumber: 2,
            quote: longPassage,
            relevanceReason: 'Complete holding on proportionality.'
          }
        ],
        [
          {
            chunkId: 'chunk-long',
            documentId: 'doc-1',
            documentTitle: 'Privacy Judgment',
            documentType: 'judgment',
            pageNumber: 2,
            pageStart: 2,
            pageEnd: 2,
            text: longPassage,
            highlight: '',
            hybridScore: 0.95,
            matchedBy: ['keyword', 'semantic']
          }
        ]
      );

      expect(summary.verifiedCount).toBe(1);
      expect(verified[0].quote).toBe(longPassage);
      expect(verified[0].fullExcerpt).toBe(longPassage);
      expect(verified[0].quoteMatchMethod).toBe('exact');
      expect(verified[0].verificationScope).toBe('quote-only');
    });

    it('rejects short generic quotes and unsupported fabricated claims', () => {
      const { verified, summary } = verifyCitationsAgainstRetrieved(
        [
          {
            citationId: 'C1',
            chunkId: 'chunk-1',
            documentId: 'doc-1',
            pageNumber: 1,
            quote: 'Act of 2024',
            relevanceReason: 'Too generic and not a supporting substring'
          },
          {
            citationId: 'C2',
            chunkId: 'chunk-1',
            documentId: 'doc-1',
            pageNumber: 1,
            quote: 'The court awarded punitive damages of ten million dollars for breach of warranty.',
            relevanceReason: 'Completely unsupported claim'
          }
        ],
        [
          {
            chunkId: 'chunk-1',
            documentId: 'doc-1',
            documentTitle: 'Digital Evidence Act',
            documentType: 'statute',
            pageNumber: 1,
            pageStart: 1,
            pageEnd: 1,
            text: 'Section 4 establishes that electronic records require a signed SHA-256 integrity certificate for admissibility.',
            highlight: '',
            hybridScore: 0.85,
            matchedBy: ['keyword']
          }
        ]
      );

      expect(verified).toHaveLength(0);
      expect(summary.rejectedCount).toBe(2);
    });

    it('resolves exact page numbers inside multi-page chunks using source page text', () => {
      const page = resolveAccuratePageNumber(
        'Blanket metadata retention must not exceed 180 days.',
        {
          chunkId: 'chunk-span',
          documentId: 'doc-1',
          documentTitle: 'Privacy Judgment',
          documentType: 'judgment',
          pageNumber: 1,
          pageStart: 1,
          pageEnd: 2,
          text: 'Procedural history... Blanket metadata retention must not exceed 180 days.',
          highlight: '',
          hybridScore: 0.9,
          matchedBy: ['keyword']
        },
        1,
        [
          { pageNumber: 1, text: 'Procedural history and parties.' },
          { pageNumber: 2, text: 'Holding: Blanket metadata retention must not exceed 180 days.' }
        ]
      );

      expect(page).toBe(2);
    });
  });

  describe('Document comparison exact matches', () => {
    it('deduplicates exact concept and statute matches case-insensitively', () => {
      const comparison = buildBaselineComparison([
        {
          id: 'd1',
          title: 'Doc 1',
          documentType: 'judgment',
          pageCount: 2,
          wordCount: 300,
          intelligence: {
            keyConcepts: ['Data Protection', 'Proportionality'],
            statutesReferenced: ['Article 21', 'Section 69B']
          }
        },
        {
          id: 'd2',
          title: 'Doc 2',
          documentType: 'contract',
          pageCount: 2,
          wordCount: 250,
          intelligence: {
            keyConcepts: ['data protection', 'Indemnification'],
            statutesReferenced: ['article 21']
          }
        }
      ]);

      expect(comparison.exactSharedConcepts).toEqual(['Data Protection']);
      expect(comparison.exactSharedStatutes).toEqual(['Article 21']);
      expect(comparison.uniqueConceptsByDoc.d1).toEqual(['Proportionality']);
      expect(comparison.uniqueConceptsByDoc.d2).toEqual(['Indemnification']);
    });
  });
});
