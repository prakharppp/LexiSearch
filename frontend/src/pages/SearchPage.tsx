import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Search, Loader2, Info, ExternalLink } from 'lucide-react';
import { apiClient } from '../api/client';
import type { HybridSearchResponse, SearchMode } from '../types/api';
import { HighlightedSnippet } from '../utils/highlight';

export function SearchPage(): React.ReactElement {
  const [query, setQuery] = useState('');
  const [mode, setMode] = useState<SearchMode>('hybrid');
  const [documentType, setDocumentType] = useState('');
  const [jurisdiction, setJurisdiction] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [response, setResponse] = useState<HybridSearchResponse | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.search({
        query: query.trim(),
        mode,
        documentType: documentType || undefined,
        jurisdiction: jurisdiction.trim() || undefined,
        limit: 12
      });
      setResponse(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Search failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-semibold text-ink-900 dark:text-white">
          Hybrid Legal Search
        </h1>
        <p className="mt-1 text-sm text-ink-500 dark:text-ink-400">
          Combine keyword relevance (BM25 / Elasticsearch) with semantic vector similarity (Gemini
          embeddings / Milvus) via Reciprocal Rank Fusion.
        </p>
      </div>

      <form
        onSubmit={handleSearch}
        className="space-y-4 rounded-xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900"
      >
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-3 h-4 w-4 text-ink-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search legal principles, clauses, statutes, or factual issues..."
              className="w-full rounded-lg border border-ink-300 bg-white py-2.5 pl-10 pr-4 text-sm focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600 dark:border-ink-700 dark:bg-ink-950 dark:text-white"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !query.trim()}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-brand-700 px-6 py-2.5 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-60"
          >
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            Search
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1 rounded-lg bg-ink-100 p-1 dark:bg-ink-800">
            {(['hybrid', 'keyword', 'semantic'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`rounded-md px-3 py-1 font-medium capitalize transition-colors ${
                  mode === m
                    ? 'bg-white text-ink-900 shadow-sm dark:bg-ink-900 dark:text-white'
                    : 'text-ink-600 hover:text-ink-900 dark:text-ink-400'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <select
            value={documentType}
            onChange={(e) => setDocumentType(e.target.value)}
            className="rounded-lg border border-ink-300 bg-white px-3 py-1.5 capitalize dark:border-ink-700 dark:bg-ink-950 dark:text-white"
          >
            <option value="">All document types</option>
            <option value="judgment">Judgment</option>
            <option value="statute">Statute</option>
            <option value="contract">Contract</option>
            <option value="regulation">Regulation</option>
            <option value="brief">Brief</option>
            <option value="other">Other</option>
          </select>

          <input
            type="text"
            value={jurisdiction}
            onChange={(e) => setJurisdiction(e.target.value)}
            placeholder="Filter jurisdiction..."
            className="rounded-lg border border-ink-300 bg-white px-3 py-1.5 dark:border-ink-700 dark:bg-ink-950 dark:text-white"
          />
        </div>
      </form>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {response && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-600 dark:text-ink-400">
            <span>
              Showing <strong>{response.results.length}</strong> passages · Mode:{' '}
              <span className="font-mono">{response.effectiveMode}</span>
            </span>
            <span>
              Backends: <span className="font-mono">{response.engines.keywordBackend}</span> +{' '}
              <span className="font-mono">{response.engines.vectorBackend}</span>
            </span>
          </div>

          {response.notice && (
            <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{response.notice}</span>
            </div>
          )}

          {response.results.length === 0 ? (
            <div className="rounded-xl border border-dashed border-ink-300 bg-white p-10 text-center text-sm text-ink-500 dark:border-ink-700 dark:bg-ink-900">
              No matching passages found. Try broadening your query or uploading relevant documents.
            </div>
          ) : (
            <div className="space-y-3">
              {response.results.map((hit) => (
                <article
                  key={hit.chunkId}
                  className="rounded-xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <Link
                        to={`/documents/${hit.documentId}`}
                        className="inline-flex items-center gap-1.5 font-serif text-base font-semibold text-ink-900 hover:text-brand-700 dark:text-white dark:hover:text-brand-400"
                      >
                        {hit.documentTitle}
                        <ExternalLink className="h-3.5 w-3.5" />
                      </Link>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-ink-500 dark:text-ink-400">
                        <span className="capitalize">{hit.documentType}</span>
                        <span>·</span>
                        <span className="font-medium text-brand-700 dark:text-brand-400">
                          Page {hit.pageStart}
                          {hit.pageEnd > hit.pageStart ? `–${hit.pageEnd}` : ''}
                        </span>
                        {hit.sectionHeading && (
                          <>
                            <span>·</span>
                            <span>{hit.sectionHeading}</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px]">
                      {hit.matchedBy.map((src) => (
                        <span
                          key={src}
                          className="rounded-full bg-brand-50 px-2 py-0.5 font-medium capitalize text-brand-700 dark:bg-brand-900/40 dark:text-brand-200"
                        >
                          {src}
                        </span>
                      ))}
                      <span className="rounded bg-ink-100 px-2 py-0.5 font-mono text-ink-700 dark:bg-ink-800 dark:text-ink-300">
                        Score: {hit.hybridScore.toFixed(3)}
                      </span>
                    </div>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-ink-700 dark:text-ink-300">
                    <HighlightedSnippet snippet={hit.highlight} />
                  </p>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
