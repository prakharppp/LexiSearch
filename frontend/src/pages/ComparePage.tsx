import React, { useEffect, useState } from 'react';
import { GitCompareArrows, Loader2, Sparkles } from 'lucide-react';
import { apiClient, resolveDocumentId } from '../api/client';
import type { DocumentComparisonResponse, LegalDocumentSummary } from '../types/api';

export function ComparePage(): React.ReactElement {
  const [docs, setDocs] = useState<LegalDocumentSummary[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [mode, setMode] = useState<'extractive' | 'ai'>('extractive');
  const [loading, setLoading] = useState(true);
  const [comparing, setComparing] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<DocumentComparisonResponse | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!comparing) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [comparing]);

  useEffect(() => {
    apiClient
      .listDocuments({ status: 'ready', limit: 50 })
      .then((res) => setDocs(res.items))
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load documents'))
      .finally(() => setLoading(false));
  }, []);

  const toggleDoc = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id);
      if (prev.length >= 5) return prev;
      return [...prev, id];
    });
  };

  const handleCompare = async () => {
    if (selectedIds.length < 2) return;
    setComparing(true);
    setError('');
    try {
      const res = await apiClient.compareDocuments(selectedIds, mode);
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Comparison failed');
    } finally {
      setComparing(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-serif text-2xl font-semibold text-ink-900 dark:text-white">
          Compare Legal Documents
        </h1>
        <p className="mt-1 text-sm text-ink-500 dark:text-ink-400">
          Select 2 to 5 processed documents to compare concepts, statutory citations, and substantive differences.
        </p>
      </div>

      <section className="rounded-xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900">
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-ink-500">
            <Loader2 className="h-4 w-4 animate-spin text-brand-600" />
            Loading ready documents...
          </div>
        ) : docs.length < 2 ? (
          <p className="text-sm text-ink-500">
            Upload at least 2 legal PDFs to run side-by-side comparison.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {docs.map((doc) => {
                const id = resolveDocumentId(doc);
                const selected = selectedIds.includes(id);
                return (
                  <label
                    key={id}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-lg border p-3 text-sm transition-colors ${
                      selected
                        ? 'border-brand-600 bg-brand-50/70 dark:border-brand-500 dark:bg-brand-900/30'
                        : 'border-ink-200 hover:bg-ink-50 dark:border-ink-700 dark:hover:bg-ink-800/40'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={selected}
                      onChange={() => toggleDoc(id)}
                      className="mt-0.5 rounded border-ink-300 text-brand-600"
                    />
                    <div className="min-w-0">
                      <div className="truncate font-medium text-ink-900 dark:text-white">
                        {doc.title}
                      </div>
                      <div className="text-xs capitalize text-ink-500 dark:text-ink-400">
                        {doc.documentType} · {doc.pageCount} pages
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <div className="flex items-center gap-1 rounded-lg bg-ink-100 p-1 text-xs dark:bg-ink-800">
                <button
                  type="button"
                  onClick={() => setMode('extractive')}
                  className={`rounded-md px-3 py-1.5 font-medium ${
                    mode === 'extractive'
                      ? 'bg-white text-ink-900 shadow-sm dark:bg-ink-900 dark:text-white'
                      : 'text-ink-600 dark:text-ink-400'
                  }`}
                >
                  Extractive Baseline
                </button>
                <button
                  type="button"
                  onClick={() => setMode('ai')}
                  className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 font-medium ${
                    mode === 'ai'
                      ? 'bg-white text-ink-900 shadow-sm dark:bg-ink-900 dark:text-white'
                      : 'text-ink-600 dark:text-ink-400'
                  }`}
                >
                  <Sparkles className="h-3 w-3" /> Gemini AI Analysis
                </button>
              </div>

              <button
                type="button"
                disabled={selectedIds.length < 2 || comparing}
                onClick={() => void handleCompare()}
                className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-60"
              >
                {comparing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <GitCompareArrows className="h-4 w-4" />
                )}
                {comparing ? `Comparing... (${elapsedSec}s)` : `Compare (${selectedIds.length})`}
              </button>
            </div>
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {result && (
        <div className="space-y-6">
          {result.aiComparison && (
            <section className="rounded-xl border border-brand-200 bg-brand-50/70 p-5 dark:border-brand-700/70 dark:bg-brand-950/60">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-ink-900 dark:text-brand-100">
                  AI Comparative Synthesis ({result.model})
                </h2>
                {result.latencyMs !== undefined && (
                  <span className="rounded bg-brand-100 px-2 py-0.5 font-mono text-[11px] text-brand-800 dark:bg-brand-900/80 dark:text-brand-200">
                    {(result.latencyMs / 1000).toFixed(1)}s
                  </span>
                )}
              </div>
              <p className="text-sm leading-relaxed text-ink-800 dark:text-ink-100">
                {result.aiComparison.executiveSummary}
              </p>
              {result.aiComparison.keyDifferences.length > 0 && (
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-brand-200 text-ink-700 dark:border-brand-800 dark:text-brand-200">
                      <tr>
                        <th className="py-2 pr-4 font-semibold">Dimension</th>
                        <th className="py-2 font-semibold">Comparison</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-brand-200/70 dark:divide-brand-900/80">
                      {result.aiComparison.keyDifferences.map((diff, i) => (
                        <tr key={i}>
                          <td className="py-2 pr-4 font-medium text-ink-900 dark:text-white">
                            {diff.dimension}
                          </td>
                          <td className="py-2 text-ink-700 dark:text-ink-200">{diff.comparison}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            <section className="rounded-xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900">
              <h3 className="mb-1 text-sm font-semibold text-ink-900 dark:text-white">
                Exact Concept Matches
              </h3>
              <p className="mb-3 text-[11px] text-ink-500 dark:text-ink-400">
                Identical legal terms extracted across 2+ documents.
              </p>
              {(result.exactSharedConcepts ?? result.sharedConcepts).length === 0 ? (
                <p className="text-xs text-ink-500 dark:text-ink-400">No exact overlapping concepts detected.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {(result.exactSharedConcepts ?? result.sharedConcepts).map((c) => (
                    <span
                      key={c}
                      className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/80 dark:text-emerald-200 dark:ring-1 dark:ring-emerald-700/60"
                    >
                      {c}
                    </span>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900">
              <h3 className="mb-1 text-sm font-semibold text-ink-900 dark:text-white">
                Exact Statutory Citations
              </h3>
              <p className="mb-3 text-[11px] text-ink-500 dark:text-ink-400">
                Same statute/article referenced in multiple documents.
              </p>
              {(result.exactSharedStatutes ?? result.sharedStatutes).length === 0 ? (
                <p className="text-xs text-ink-500 dark:text-ink-400">No overlapping statutory citations detected.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {(result.exactSharedStatutes ?? result.sharedStatutes).map((s) => (
                    <span
                      key={s}
                      className="rounded bg-ink-100 px-2 py-0.5 font-mono text-xs text-ink-800 dark:bg-ink-800 dark:text-ink-100"
                    >
                      {s}
                    </span>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900">
              <h3 className="mb-1 text-sm font-semibold text-ink-900 dark:text-white">
                Semantically Related Themes
              </h3>
              <p className="mb-3 text-[11px] text-ink-500 dark:text-ink-400">
                Broader AI-identified themes (may use different wording).
              </p>
              {!result.semanticSharedThemes || result.semanticSharedThemes.length === 0 ? (
                <p className="text-xs text-ink-500 dark:text-ink-400">
                  {result.analysisMode === 'gemini'
                    ? 'No additional semantic themes beyond exact matches.'
                    : 'Run Gemini AI Analysis to identify semantically related themes.'}
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {result.semanticSharedThemes.map((theme) => (
                    <span
                      key={theme}
                      className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-medium text-brand-800 dark:bg-brand-900/70 dark:text-brand-100 dark:ring-1 dark:ring-brand-600/60"
                    >
                      {theme}
                    </span>
                  ))}
                </div>
              )}
            </section>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            {result.documents.map((doc) => (
              <section
                key={doc.id}
                className="rounded-xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900"
              >
                <h3 className="font-serif text-base font-semibold text-ink-900 dark:text-white">
                  {doc.title}
                </h3>
                <div className="mt-1 text-xs capitalize text-ink-500 dark:text-ink-400">
                  {doc.documentType} · {doc.pageCount} pages · {doc.wordCount.toLocaleString()} words
                </div>
                <p className="mt-3 text-xs leading-relaxed text-ink-700 dark:text-ink-300">
                  {doc.summary || 'No summary available.'}
                </p>
                {result.uniqueConceptsByDoc[doc.id]?.length > 0 && (
                  <div className="mt-3">
                    <div className="mb-1 text-[11px] font-medium text-ink-500">Unique concepts</div>
                    <div className="flex flex-wrap gap-1">
                      {result.uniqueConceptsByDoc[doc.id].map((c) => (
                        <span
                          key={c}
                          className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] text-brand-700 dark:bg-brand-900/40 dark:text-brand-200"
                        >
                          {c}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
