import React, { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Sparkles,
  RefreshCw,
  Loader2,
  BookOpen,
  FileText,
  Layers,
  ExternalLink
} from 'lucide-react';
import { apiClient } from '../api/client';
import type { DocumentChunkItem, LegalDocumentDetail } from '../types/api';

type Tab = 'intelligence' | 'pages' | 'chunks' | 'pdf';

export function DocumentDetailPage(): React.ReactElement {
  const { id = '' } = useParams();
  const [doc, setDoc] = useState<LegalDocumentDetail | null>(null);
  const [chunks, setChunks] = useState<DocumentChunkItem[]>([]);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<Tab>('intelligence');
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<'analyze' | 'reindex' | null>(null);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!busyAction) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [busyAction]);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const [docRes, chunksRes] = await Promise.all([
          apiClient.getDocument(id),
          apiClient.getDocumentChunks(id, 1, 50)
        ]);
        if (active) {
          setDoc(docRes.document);
          setChunks(chunksRes.chunks);
        }
      } catch (err) {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load document');
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [id]);

  useEffect(() => {
    let createdUrl: string | null = null;
    if (activeTab === 'pdf' && !pdfUrl && id) {
      apiClient
        .fetchDocumentPdfBlobUrl(id)
        .then((url) => {
          createdUrl = url;
          setPdfUrl(url);
        })
        .catch((err) => setError(err instanceof Error ? err.message : 'Could not load PDF'));
    }
    return () => {
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [activeTab, id, pdfUrl]);

  const handleAnalyze = async () => {
    setBusyAction('analyze');
    setError('');
    setNotice('');
    try {
      const res = await apiClient.analyzeDocument(id);
      setDoc((prev) => (prev ? { ...prev, intelligence: res.intelligence } : prev));
      const timing = res.latencyMs !== undefined ? ` in ${(res.latencyMs / 1000).toFixed(1)}s` : '';
      setNotice(`Gemini intelligence analysis updated using ${res.model}${timing}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setBusyAction(null);
    }
  };

  const handleReindex = async () => {
    setBusyAction('reindex');
    setError('');
    setNotice('');
    try {
      const res = await apiClient.reindexDocument(id);
      setDoc((prev) =>
        prev
          ? {
              ...prev,
              indexStatus: res.indexStatus as LegalDocumentDetail['indexStatus']
            }
          : prev
      );
      setNotice('Document re-indexed across lexical and vector stores.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Re-indexing failed');
    } finally {
      setBusyAction(null);
    }
  };

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-ink-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-brand-600" />
        Loading document details...
      </div>
    );
  }

  if (!doc) {
    return (
      <div className="space-y-4">
        <Link to="/documents" className="inline-flex items-center gap-1.5 text-sm text-brand-600">
          <ArrowLeft className="h-4 w-4" /> Back to library
        </Link>
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error || 'Document not found.'}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <Link
            to="/documents"
            className="mb-2 inline-flex items-center gap-1 text-xs font-medium text-ink-500 hover:text-brand-700 dark:text-ink-400"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Document Library
          </Link>
          <h1 className="font-serif text-2xl font-semibold text-ink-900 dark:text-white">
            {doc.title}
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-ink-500 dark:text-ink-400">
            <span className="capitalize">{doc.documentType}</span>
            <span>·</span>
            <span>{doc.pageCount} pages</span>
            <span>·</span>
            <span>{doc.wordCount.toLocaleString()} words</span>
            <span>·</span>
            <span>{doc.chunkCount} chunks</span>
            {doc.court && (
              <>
                <span>·</span>
                <span>{doc.court}</span>
              </>
            )}
            {doc.caseCitation && (
              <>
                <span>·</span>
                <span className="font-mono">{doc.caseCitation}</span>
              </>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleReindex()}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-300 bg-white px-3 py-2 text-xs font-medium text-ink-700 hover:bg-ink-50 disabled:opacity-60 dark:border-ink-700 dark:bg-ink-900 dark:text-ink-200 dark:hover:bg-ink-800"
          >
            {busyAction === 'reindex' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RefreshCw className="h-3.5 w-3.5" />
            )}
            Re-index Vectors
          </button>
          <button
            type="button"
            onClick={() => void handleAnalyze()}
            disabled={busyAction !== null}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-brand-800 disabled:opacity-60"
          >
            {busyAction === 'analyze' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            {busyAction === 'analyze' ? `Analyzing... (${elapsedSec}s)` : 'Run Gemini Analysis'}
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800 dark:border-emerald-900/60 dark:bg-emerald-950/40 dark:text-emerald-300">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-1 border-b border-ink-200 dark:border-ink-800">
        {(
          [
            { id: 'intelligence', label: 'Legal Intelligence', icon: Sparkles },
            { id: 'pages', label: `Extracted Pages (${doc.pages.length})`, icon: BookOpen },
            { id: 'chunks', label: `Indexed Chunks (${chunks.length})`, icon: Layers },
            { id: 'pdf', label: 'Original PDF', icon: FileText }
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`inline-flex items-center gap-1.5 border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
                active
                  ? 'border-brand-700 text-brand-700 dark:border-brand-400 dark:text-brand-300'
                  : 'border-transparent text-ink-500 hover:text-ink-900 dark:text-ink-400 dark:hover:text-white'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      {activeTab === 'intelligence' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="space-y-6 lg:col-span-2">
            <section className="rounded-xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900">
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-ink-900 dark:text-white">Summary</h2>
                <span className="rounded bg-ink-100 px-2 py-0.5 text-[11px] font-medium capitalize text-ink-600 dark:bg-ink-800 dark:text-ink-300">
                  Mode: {doc.intelligence.analysisMode}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-ink-700 dark:text-ink-300">
                {doc.intelligence.summary || 'No summary extracted yet.'}
              </p>
            </section>

            <section className="rounded-xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900">
              <h2 className="mb-3 text-sm font-semibold text-ink-900 dark:text-white">
                Important Sections
              </h2>
              {doc.intelligence.importantSections.length === 0 ? (
                <p className="text-sm text-ink-500">No structured section headings detected.</p>
              ) : (
                <div className="space-y-3">
                  {doc.intelligence.importantSections.map((sec, idx) => (
                    <div
                      key={idx}
                      className="rounded-lg border border-ink-100 bg-ink-50 p-3 dark:border-ink-800 dark:bg-ink-950/60"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-medium text-ink-900 dark:text-white">
                          {sec.heading}
                        </span>
                        <span className="shrink-0 rounded bg-brand-50 px-2 py-0.5 text-[11px] font-medium text-brand-700 dark:bg-brand-900/40 dark:text-brand-200">
                          Page {sec.pageNumber}
                        </span>
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-ink-600 dark:text-ink-400">
                        {sec.snippet}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>

          <div className="space-y-6">
            <section className="rounded-xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900">
              <h2 className="mb-3 text-sm font-semibold text-ink-900 dark:text-white">
                Key Legal Concepts
              </h2>
              {doc.intelligence.keyConcepts.length === 0 ? (
                <p className="text-xs text-ink-500">None extracted.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {doc.intelligence.keyConcepts.map((c) => (
                    <span
                      key={c}
                      className="rounded-full bg-brand-50 px-2.5 py-1 text-xs font-medium text-brand-700 dark:bg-brand-900/40 dark:text-brand-200"
                    >
                      {c}
                    </span>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900">
              <h2 className="mb-3 text-sm font-semibold text-ink-900 dark:text-white">
                Statutes &amp; Articles Referenced
              </h2>
              {doc.intelligence.statutesReferenced.length === 0 ? (
                <p className="text-xs text-ink-500">None detected.</p>
              ) : (
                <ul className="space-y-1.5 text-xs text-ink-700 dark:text-ink-300">
                  {doc.intelligence.statutesReferenced.map((s) => (
                    <li key={s} className="font-mono">
                      • {s}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            {doc.intelligence.parties.length > 0 && (
              <section className="rounded-xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900">
                <h2 className="mb-2 text-sm font-semibold text-ink-900 dark:text-white">Parties</h2>
                <ul className="space-y-1 text-xs text-ink-700 dark:text-ink-300">
                  {doc.intelligence.parties.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}

      {activeTab === 'pages' && (
        <div className="space-y-4">
          {doc.pages.map((page) => (
            <article
              key={page.pageNumber}
              className="rounded-xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900"
            >
              <div className="mb-2 flex items-center justify-between border-b border-ink-100 pb-2 dark:border-ink-800">
                <span className="text-xs font-semibold uppercase tracking-wider text-brand-700 dark:text-brand-400">
                  Page {page.pageNumber}
                </span>
                <span className="text-[11px] text-ink-400">{page.charCount} chars</span>
              </div>
              <pre className="whitespace-pre-wrap font-serif text-sm leading-relaxed text-ink-800 dark:text-ink-200">
                {page.text || '(No text extracted on this page)'}
              </pre>
            </article>
          ))}
        </div>
      )}

      {activeTab === 'chunks' && (
        <div className="space-y-3">
          {chunks.map((chunk) => (
            <div
              key={chunk._id}
              className="rounded-xl border border-ink-200 bg-white p-4 dark:border-ink-800 dark:bg-ink-900"
            >
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="rounded bg-ink-100 px-2 py-0.5 font-mono font-medium text-ink-700 dark:bg-ink-800 dark:text-ink-300">
                    Chunk #{chunk.chunkIndex}
                  </span>
                  <span className="text-brand-700 dark:text-brand-400">
                    Page {chunk.pageStart}
                    {chunk.pageEnd > chunk.pageStart ? `–${chunk.pageEnd}` : ''}
                  </span>
                  {chunk.sectionHeading && (
                    <span className="truncate font-medium text-ink-700 dark:text-ink-300">
                      · {chunk.sectionHeading}
                    </span>
                  )}
                </div>
                <span className="text-ink-400">~{chunk.tokenEstimate} tokens</span>
              </div>
              <p className="text-xs leading-relaxed text-ink-700 dark:text-ink-300">{chunk.text}</p>
            </div>
          ))}
        </div>
      )}

      {activeTab === 'pdf' && (
        <div className="overflow-hidden rounded-xl border border-ink-200 bg-white dark:border-ink-800 dark:bg-ink-900">
          {pdfUrl ? (
            <div>
              <div className="flex items-center justify-end border-b border-ink-200 px-4 py-2 dark:border-ink-800">
                <a
                  href={pdfUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:underline"
                >
                  Open in new tab <ExternalLink className="h-3.5 w-3.5" />
                </a>
              </div>
              <iframe src={pdfUrl} title={doc.title} className="h-[700px] w-full" />
            </div>
          ) : (
            <div className="flex h-64 items-center justify-center text-sm text-ink-500">
              <Loader2 className="mr-2 h-5 w-5 animate-spin text-brand-600" />
              Loading original PDF...
            </div>
          )}
        </div>
      )}
    </div>
  );
}
