import type { HybridSearchResultItem } from './hybridSearch.service.js';

export interface RetrievalEvalCase {
  id: string;
  query: string;
  expectedDocumentTitleSubstring: string;
  expectedPageNumber: number;
  expectedKeywords: string[];
}

export interface RetrievalEvalCaseResult {
  id: string;
  query: string;
  hitAtK: boolean;
  reciprocalRank: number;
  keywordCoverage: number;
  topMatchedDocument?: string;
  topMatchedPage?: number;
}

export interface RetrievalEvaluationSummary {
  totalCases: number;
  k: number;
  recallAtK: number;
  meanReciprocalRank: number;
  averageKeywordCoverage: number;
  results: RetrievalEvalCaseResult[];
}

export function evaluateRetrievalResults(
  cases: Array<{
    evalCase: RetrievalEvalCase;
    hits: HybridSearchResultItem[];
  }>,
  k = 5
): RetrievalEvaluationSummary {
  const results: RetrievalEvalCaseResult[] = [];
  let hitsCount = 0;
  let mrrSum = 0;
  let coverageSum = 0;

  for (const { evalCase, hits } of cases) {
    const topK = hits.slice(0, k);
    let firstRelevantRank = 0;

    for (let idx = 0; idx < topK.length; idx++) {
      const hit = topK[idx];
      const matchesTitle = hit.documentTitle
        .toLowerCase()
        .includes(evalCase.expectedDocumentTitleSubstring.toLowerCase());
      const matchesPage =
        evalCase.expectedPageNumber >= hit.pageStart &&
        evalCase.expectedPageNumber <= hit.pageEnd;

      if (matchesTitle && matchesPage) {
        firstRelevantRank = idx + 1;
        break;
      }
    }

    const hitAtK = firstRelevantRank > 0;
    const reciprocalRank = hitAtK ? 1 / firstRelevantRank : 0;

    const combinedText = topK.map((h) => h.text.toLowerCase()).join(' ');
    const matchedKeywords = evalCase.expectedKeywords.filter((kw) =>
      combinedText.includes(kw.toLowerCase())
    );
    const keywordCoverage =
      evalCase.expectedKeywords.length > 0
        ? matchedKeywords.length / evalCase.expectedKeywords.length
        : 1;

    if (hitAtK) hitsCount++;
    mrrSum += reciprocalRank;
    coverageSum += keywordCoverage;

    results.push({
      id: evalCase.id,
      query: evalCase.query,
      hitAtK,
      reciprocalRank: Number(reciprocalRank.toFixed(4)),
      keywordCoverage: Number(keywordCoverage.toFixed(4)),
      topMatchedDocument: topK[0]?.documentTitle,
      topMatchedPage: topK[0]?.pageNumber
    });
  }

  const totalCases = cases.length || 1;
  return {
    totalCases: cases.length,
    k,
    recallAtK: Number((hitsCount / totalCases).toFixed(4)),
    meanReciprocalRank: Number((mrrSum / totalCases).toFixed(4)),
    averageKeywordCoverage: Number((coverageSum / totalCases).toFixed(4)),
    results
  };
}
