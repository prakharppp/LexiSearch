import { describe, expect, it } from 'vitest';
import { loadEnv } from '../config/env.js';
import {
  computeRemainingDeadlineMs,
  isQuotaOrRateLimitError,
  mapGeminiError,
  resolveThinkingLevel,
  withTimeout
} from '../services/gemini.service.js';
import { buildBaselineComparison } from '../services/intelligence.service.js';
import {
  resolveAccuratePageNumber,
  verifyCitationsAgainstRetrieved
} from '../services/rag.service.js';
import { GatewayTimeoutError, TooManyRequestsError } from '../utils/errors.js';

describe('Production-Readiness Regression Tests', () => {
  describe('Gemini latency, thinking settings, deadlines, and quota handling', () => {
    it('defaults generation and fast models to gemini-3.5-flash-lite with timeout shorter than frontend', () => {
      const cfg = loadEnv({ NODE_ENV: 'test' });
      expect(cfg.geminiModel).toBe('gemini-3.5-flash-lite');
      expect(cfg.geminiFastModel).toBe('gemini-3.5-flash-lite');
      expect(cfg.geminiThinkingLevel).toBe('minimal');
      expect(cfg.geminiTimeoutMs).toBeLessThan(60000);
    });

    it('only emits model-supported thinking_level values and omits for gemini-helium or unknown models', () => {
      expect(resolveThinkingLevel('gemini-3.5-flash-lite', 'minimal')).toBe('minimal');
      expect(resolveThinkingLevel('gemini-3.1-flash-lite', 'low')).toBe('low');
      expect(resolveThinkingLevel('gemini-4-hydrogen', 'minimal')).toBe('low');
      expect(resolveThinkingLevel('gemini-3.8-flash', 'minimal')).toBe('low');
      expect(resolveThinkingLevel('gemini-helium', 'low')).toBeUndefined();
      expect(resolveThinkingLevel('gemini-helium', 'minimal')).toBeUndefined();
      expect(resolveThinkingLevel('custom-future-model', 'low')).toBeUndefined();
      expect(resolveThinkingLevel('gemini-3.5-flash-lite', 'default')).toBeUndefined();
    });

    it('enforces an overall deadline without resetting timeout budget on retries', () => {
      const almostExpired = Date.now() + 500;
      expect(() =>
        computeRemainingDeadlineMs(almostExpired, 40000, 'RAG retry')
      ).toThrow(GatewayTimeoutError);

      const plentyLeft = Date.now() + 20000;
      const remaining = computeRemainingDeadlineMs(plentyLeft, 40000, 'RAG retry');
      expect(remaining).toBeLessThanOrEqual(20000);
      expect(remaining).toBeGreaterThan(15000);
    });

    it('maps 429 and RESOURCE_EXHAUSTED quota errors to HTTP 429 TooManyRequestsError', () => {
      const quotaErr = Object.assign(new Error('RESOURCE_EXHAUSTED: daily quota exceeded'), {
        status: 429
      });
      expect(isQuotaOrRateLimitError(quotaErr)).toBe(true);

      const mapped = mapGeminiError(quotaErr, 'gemini-helium');
      expect(mapped).toBeInstanceOf(TooManyRequestsError);
      expect((mapped as TooManyRequestsError).statusCode).toBe(429);
      expect(mapped.message).toContain('gemini-helium');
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
