import { chunkCleanedPages, cleanPages } from '../services/chunking.service.js';
import {
  type RetrievalEvalCase,
  evaluateRetrievalResults
} from '../services/evaluation.service.js';
import {
  type KeywordSearchHit,
  buildSafeHighlightedSnippet,
  tokenizeLegalText
} from '../services/keywordSearch.service.js';
import { extractPdfFromBuffer } from '../services/pdf.service.js';
import { SAMPLE_LEGAL_SPECS, buildPdfFromSpec } from './generateSampleDocs.js';

const BENCHMARK_CASES: RetrievalEvalCase[] = [
  {
    id: 'eval-privacy-proportionality',
    query: 'What four-part proportionality standard applies under Article 21?',
    expectedDocumentTitleSubstring: 'SUPREME COURT OF REPUBLICA',
    expectedPageNumber: 2,
    expectedKeywords: ['proportionality', 'necessity', 'Article 21']
  },
  {
    id: 'eval-retention-limit',
    query: 'What is the maximum retention limit ordered by the court?',
    expectedDocumentTitleSubstring: 'SUPREME COURT OF REPUBLICA',
    expectedPageNumber: 2,
    expectedKeywords: ['180 days', 'judicial oversight']
  },
  {
    id: 'eval-msa-liability',
    query: 'What is the limitation of liability cap in the software agreement?',
    expectedDocumentTitleSubstring: 'MASTER ENTERPRISE SOFTWARE',
    expectedPageNumber: 2,
    expectedKeywords: ['twelve (12) months', 'aggregate liability']
  },
  {
    id: 'eval-digital-evidence-hash',
    query: 'What SHA-256 certificate and chain of custody declaration is required for secondary electronic records?',
    expectedDocumentTitleSubstring: 'ELECTRONIC EVIDENCE',
    expectedPageNumber: 2,
    expectedKeywords: ['SHA-256', 'chain of custody']
  }
];

function scoreInMemoryBm25(
  chunks: Array<{
    chunkId: string;
    documentId: string;
    documentTitle: string;
    documentType: string;
    pageNumber: number;
    pageStart: number;
    pageEnd: number;
    sectionHeading?: string;
    text: string;
  }>,
  query: string,
  limit = 5
) {
  const queryTerms = [...new Set(tokenizeLegalText(query))];
  const docs = chunks.map((c) => {
    const tokens = tokenizeLegalText(`${c.documentTitle} ${c.sectionHeading ?? ''} ${c.text}`);
    const tf = new Map<string, number>();
    for (const t of tokens) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { c, tokens, tf };
  });
  const avgLen = docs.reduce((s, d) => s + d.tokens.length, 0) / Math.max(1, docs.length);
  const k1 = 1.5;
  const b = 0.75;

  const hits: KeywordSearchHit[] = [];
  for (const item of docs) {
    let score = 0;
    for (const term of queryTerms) {
      const df = docs.filter((d) => d.tf.has(term)).length;
      const tf = item.tf.get(term) ?? 0;
      if (tf === 0) continue;
      const idf = Math.log(1 + (docs.length - df + 0.5) / (df + 0.5));
      score += idf * ((tf * (k1 + 1)) / (tf + k1 * (1 - b + (b * item.tokens.length) / avgLen)));
    }
    if (score > 0) {
      hits.push({
        ...item.c,
        highlight: buildSafeHighlightedSnippet(item.c.text, queryTerms),
        score,
        rank: 0
      });
    }
  }
  hits.sort((aHit, bHit) => bHit.score - aHit.score);
  return hits.slice(0, limit).map((h, i) => ({
    chunkId: h.chunkId,
    documentId: h.documentId,
    documentTitle: h.documentTitle,
    documentType: h.documentType,
    pageNumber: h.pageNumber,
    pageStart: h.pageStart,
    pageEnd: h.pageEnd,
    sectionHeading: h.sectionHeading,
    text: h.text,
    highlight: h.highlight,
    hybridScore: h.score,
    matchedBy: ['keyword' as const]
  }));
}

async function run(): Promise<void> {
  const corpusChunks: Array<{
    chunkId: string;
    documentId: string;
    documentTitle: string;
    documentType: string;
    pageNumber: number;
    pageStart: number;
    pageEnd: number;
    sectionHeading?: string;
    text: string;
  }> = [];

  for (let i = 0; i < SAMPLE_LEGAL_SPECS.length; i++) {
    const spec = SAMPLE_LEGAL_SPECS[i];
    const pdf = await buildPdfFromSpec(spec);
    const extracted = await extractPdfFromBuffer(pdf, spec.filename);
    const cleaned = cleanPages(extracted.pages);
    const drafts = chunkCleanedPages(cleaned);
    const title = cleaned[0]?.text.split('\n')[0] ?? spec.filename;

    for (const draft of drafts) {
      corpusChunks.push({
        chunkId: `doc${i}-c${draft.chunkIndex}`,
        documentId: `doc${i}`,
        documentTitle: title,
        documentType: 'sample',
        pageNumber: draft.pageNumber,
        pageStart: draft.pageStart,
        pageEnd: draft.pageEnd,
        sectionHeading: draft.sectionHeading,
        text: draft.text
      });
    }
  }

  const evaluated = BENCHMARK_CASES.map((evalCase) => ({
    evalCase,
    hits: scoreInMemoryBm25(corpusChunks, evalCase.query, 5)
  }));

  const summary = evaluateRetrievalResults(evaluated, 5);
  console.log(JSON.stringify(summary, null, 2));
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
