import type { DocumentPage, ImportantSection, LegalDocumentType } from '../models/LegalDocument.js';
import { isSectionHeading } from './chunking.service.js';

export interface ExtractedLegalSignals {
  inferredTitle?: string;
  inferredDocumentType: LegalDocumentType;
  court?: string;
  caseCitation?: string;
  decisionDate?: string;
  jurisdiction?: string;
  statutesReferenced: string[];
  parties: string[];
  importantSections: ImportantSection[];
  keyConcepts: string[];
  summary: string;
}

const LEGAL_CONCEPT_TERMS: string[] = [
  'due process',
  'proportionality',
  'fundamental right',
  'right to privacy',
  'judicial review',
  'arbitration',
  'indemnification',
  'limitation of liability',
  'confidentiality',
  'intellectual property',
  'chain of custody',
  'admissibility',
  'electronic record',
  'burden of proof',
  'jurisdiction',
  'breach of contract',
  'force majeure',
  'termination',
  'statutory interpretation',
  'natural justice',
  'fiduciary duty',
  'data protection',
  'notice and cure',
  'severability'
];

function uniqueTrimmed(values: string[], limit = 15): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const cleaned = raw.replace(/\s+/g, ' ').trim();
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= limit) break;
  }
  return out;
}

export function inferDocumentType(text: string): LegalDocumentType {
  const sample = text.slice(0, 4000).toLowerCase();
  if (/(appellant|respondent|plaintiff|defendant|judgment|coram|held that|court of appeal|supreme court)/.test(sample)) {
    return 'judgment';
  }
  if (/(whereas|hereinafter referred to as|in witness whereof|indemnify|governing law|agreement)/.test(sample)) {
    return 'contract';
  }
  if (/(be it enacted|an act to|short title|section 1\.|commencement|statutory code)/.test(sample)) {
    return 'statute';
  }
  if (/(regulation|pursuant to section|rule \d+|promulgated by|compliance directive)/.test(sample)) {
    return 'regulation';
  }
  if (/(memorandum of law|brief in support|statement of issues|prayer for relief)/.test(sample)) {
    return 'brief';
  }
  return 'other';
}

export function extractLegalIntelligenceBaseline(
  pages: DocumentPage[],
  fallbackTitle: string
): ExtractedLegalSignals {
  const fullText = pages.map((p) => p.text).join('\n\n');
  const firstPage = pages[0]?.text ?? '';

  const firstMeaningfulLines = firstPage
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length >= 6 && l.length <= 160);

  const inferredTitle = firstMeaningfulLines[0] || fallbackTitle;
  const inferredDocumentType = inferDocumentType(fullText);

  const courtMatch = fullText.match(
    /(?:IN THE\s+)?((?:SUPREME|HIGH|DISTRICT|APPELLATE|FEDERAL|CONSTITUTIONAL)\s+COURT(?:\s+OF\s+[A-Z\s]+)?)/i
  );
  const citationMatch = fullText.match(
    /\b(?:\[\d{4}\]\s+[A-Z]+\s+\d+|\d{4}\s+SCC\s+\d+|\d+\s+U\.?S\.?\s+\d+|Case\s+No\.?\s+[A-Z0-9/-]+|Civil\s+Appeal\s+No\.?\s+[A-Z0-9/-]+)/i
  );
  const dateMatch = fullText.match(
    /(?:Decided\s+on|Dated|Effective\s+Date|Judgment\s+Date)[:\s]+([A-Z][a-z]+\s+\d{1,2},?\s+\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}\s+[A-Z][a-z]+\s+\d{4})/i
  );

  const statuteMatches =
    fullText.match(
      /\b(?:Article\s+\d+[A-Za-z0-9()]*|Section\s+\d+[A-Za-z0-9()]*|Rule\s+\d+[A-Za-z0-9()]*|[A-Z][A-Za-z\s]+Act,?\s+\d{4})\b/g
    ) ?? [];

  const partyMatches: string[] = [];
  const versusMatch = firstPage.match(/([A-Z][A-Za-z0-9.,&\s]{2,60})\s+(?:v\.?|vs\.?|versus)\s+([A-Z][A-Za-z0-9.,&\s]{2,60})/i);
  if (versusMatch) {
    partyMatches.push(versusMatch[1], versusMatch[2]);
  }

  const importantSections: ImportantSection[] = [];
  for (const page of pages) {
    const blocks = page.text.split(/\n{2,}/);
    for (let i = 0; i < blocks.length; i++) {
      const lines = blocks[i].split('\n').map((l) => l.trim()).filter(Boolean);
      if (lines.length === 0) continue;
      if (isSectionHeading(lines[0])) {
        const followingText =
          lines.length > 1
            ? lines.slice(1).join(' ')
            : (blocks[i + 1] ?? '').replace(/\s+/g, ' ').trim();
        importantSections.push({
          heading: lines[0].slice(0, 180),
          pageNumber: page.pageNumber,
          snippet: (followingText || lines[0]).slice(0, 320)
        });
        if (importantSections.length >= 12) break;
      }
    }
    if (importantSections.length >= 12) break;
  }

  const lowerFull = fullText.toLowerCase();
  const matchedConcepts = LEGAL_CONCEPT_TERMS.filter((term) => lowerFull.includes(term)).map(
    (term) => term.replace(/\b\w/g, (ch) => ch.toUpperCase())
  );

  // Build deterministic extractive summary from first substantive paragraph + holding/conclusion sentences
  const sentences = fullText
    .replace(/\n+/g, ' ')
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 40 && s.length <= 420);

  const keySentences: string[] = [];
  if (sentences.length > 0) keySentences.push(sentences[0]);
  const holdingSentence = sentences.find((s) =>
    /(held that|conclude|therefore|this agreement|shall be admissible|ordered that|hereby)/i.test(s)
  );
  if (holdingSentence && !keySentences.includes(holdingSentence)) {
    keySentences.push(holdingSentence);
  }
  if (sentences.length > 2 && keySentences.length < 3) {
    const mid = sentences[Math.floor(sentences.length / 2)];
    if (!keySentences.includes(mid)) keySentences.push(mid);
  }

  const summary =
    keySentences.join(' ') ||
    fullText.slice(0, 450).replace(/\s+/g, ' ').trim() ||
    'No readable text summary available.';

  return {
    inferredTitle: inferredTitle.slice(0, 220),
    inferredDocumentType,
    court: courtMatch?.[1]?.replace(/\s+/g, ' ').trim(),
    caseCitation: citationMatch?.[0]?.trim(),
    decisionDate: dateMatch?.[1]?.trim(),
    statutesReferenced: uniqueTrimmed(statuteMatches, 15),
    parties: uniqueTrimmed(partyMatches, 6),
    importantSections,
    keyConcepts: matchedConcepts.slice(0, 12),
    summary: summary.slice(0, 1200)
  };
}

export interface DocumentComparisonBaseline {
  documents: Array<{
    id: string;
    title: string;
    documentType: LegalDocumentType;
    pageCount: number;
    wordCount: number;
    keyConcepts: string[];
    statutesReferenced: string[];
    summary?: string;
  }>;
  sharedConcepts: string[];
  sharedStatutes: string[];
  uniqueConceptsByDoc: Record<string, string[]>;
  analysisMode: 'extractive';
  disclaimer: string;
}

export function buildBaselineComparison(
  docs: Array<{
    id: string;
    title: string;
    documentType: LegalDocumentType;
    pageCount: number;
    wordCount: number;
    intelligence: {
      summary?: string;
      keyConcepts: string[];
      statutesReferenced: string[];
    };
  }>
): DocumentComparisonBaseline {
  const conceptCounts = new Map<string, number>();
  const statuteCounts = new Map<string, number>();

  for (const doc of docs) {
    for (const concept of new Set(doc.intelligence.keyConcepts)) {
      conceptCounts.set(concept, (conceptCounts.get(concept) ?? 0) + 1);
    }
    for (const statute of new Set(doc.intelligence.statutesReferenced)) {
      statuteCounts.set(statute, (statuteCounts.get(statute) ?? 0) + 1);
    }
  }

  const sharedConcepts = [...conceptCounts.entries()]
    .filter(([, count]) => count > 1)
    .map(([concept]) => concept);

  const sharedStatutes = [...statuteCounts.entries()]
    .filter(([, count]) => count > 1)
    .map(([statute]) => statute);

  const uniqueConceptsByDoc: Record<string, string[]> = {};
  for (const doc of docs) {
    uniqueConceptsByDoc[doc.id] = doc.intelligence.keyConcepts.filter(
      (c) => !sharedConcepts.includes(c)
    );
  }

  return {
    documents: docs.map((d) => ({
      id: d.id,
      title: d.title,
      documentType: d.documentType,
      pageCount: d.pageCount,
      wordCount: d.wordCount,
      keyConcepts: d.intelligence.keyConcepts,
      statutesReferenced: d.intelligence.statutesReferenced,
      summary: d.intelligence.summary
    })),
    sharedConcepts,
    sharedStatutes,
    uniqueConceptsByDoc,
    analysisMode: 'extractive',
    disclaimer:
      'Educational legal research output only. Not a substitute for qualified legal counsel.'
  };
}
