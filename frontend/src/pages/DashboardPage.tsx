import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FileText,
  Layers,
  Search,
  MessageSquareText,
  Loader2,
  ArrowRight,
  Clock,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';
import { apiClient } from '../api/client';
import type { DashboardSummary } from '../types/api';

export function DashboardPage(): React.ReactElement {
  const [data, setData] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    apiClient
      .getDashboardSummary()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Failed to load dashboard');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center text-sm text-ink-500">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-brand-600" />
        Loading research dashboard...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
        {error || 'Dashboard data unavailable.'}
      </div>
    );
  }

  const { overview, breakdown, recentDocuments, recentSearches, recentActivity, runtimeStatus } = data;
  const docTypeEntries = Object.entries(breakdown.byDocumentType);
  const maxTypeCount = Math.max(1, ...docTypeEntries.map(([, c]) => c));

  const statCards = [
    {
      label: 'Indexed Documents',
      value: overview.totalDocuments,
      sub: `${overview.readyDocuments} ready · ${overview.totalPages} pages`,
      icon: FileText
    },
    {
      label: 'Searchable Chunks',
      value: overview.totalChunks,
      sub: `${overview.vectorIndexedDocuments} vector-indexed`,
      icon: Layers
    },
    {
      label: 'Hybrid Searches',
      value: overview.totalSearches,
      sub: `Engine: ${runtimeStatus.searchBackend}`,
      icon: Search
    },
    {
      label: 'AI Research Q&As',
      value: overview.totalAiQuestions,
      sub: `${overview.totalConversations} saved threads`,
      icon: MessageSquareText
    }
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-ink-900 dark:text-white">
            Research Dashboard
          </h1>
          <p className="mt-1 text-sm text-ink-500 dark:text-ink-400">
            Live overview of your legal document corpus, indexing pipeline, and research activity.
          </p>
        </div>
        <div className="flex gap-2">
          <Link
            to="/documents"
            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-300 bg-white px-3.5 py-2 text-sm font-medium text-ink-700 hover:bg-ink-50 dark:border-ink-700 dark:bg-ink-900 dark:text-ink-200 dark:hover:bg-ink-800"
          >
            Upload PDF
          </Link>
          <Link
            to="/assistant"
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-brand-800"
          >
            Ask AI Assistant
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {statCards.map((card) => {
          const Icon = card.icon;
          return (
            <div
              key={card.label}
              className="rounded-xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium uppercase tracking-wider text-ink-500 dark:text-ink-400">
                  {card.label}
                </span>
                <Icon className="h-4 w-4 text-brand-600 dark:text-brand-400" />
              </div>
              <div className="mt-2 text-2xl font-semibold text-ink-900 dark:text-white">
                {card.value}
              </div>
              <div className="mt-1 text-xs text-ink-500 dark:text-ink-400">{card.sub}</div>
            </div>
          );
        })}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent Documents */}
        <section className="rounded-xl border border-ink-200 bg-white p-5 lg:col-span-2 dark:border-ink-800 dark:bg-ink-900">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink-900 dark:text-white">Recent Documents</h2>
            <Link
              to="/documents"
              className="text-xs font-medium text-brand-600 hover:underline dark:text-brand-400"
            >
              View library
            </Link>
          </div>
          {recentDocuments.length === 0 ? (
            <div className="rounded-lg border border-dashed border-ink-300 p-8 text-center text-sm text-ink-500 dark:border-ink-700 dark:text-ink-400">
              No legal documents uploaded yet. Upload a PDF to begin indexing and searching.
            </div>
          ) : (
            <div className="divide-y divide-ink-100 dark:divide-ink-800">
              {recentDocuments.map((doc) => (
                <Link
                  key={doc.id}
                  to={`/documents/${doc.id}`}
                  className="flex items-center justify-between py-3 transition-colors hover:bg-ink-50/70 dark:hover:bg-ink-800/40 px-2 -mx-2 rounded-lg"
                >
                  <div className="min-w-0 pr-4">
                    <div className="truncate text-sm font-medium text-ink-900 dark:text-white">
                      {doc.title}
                    </div>
                    <div className="mt-0.5 flex items-center gap-2 text-xs text-ink-500 dark:text-ink-400">
                      <span className="capitalize">{doc.documentType}</span>
                      <span>·</span>
                      <span>{doc.pageCount} pages</span>
                      <span>·</span>
                      <span>{doc.chunkCount} chunks</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {doc.processingStatus === 'ready' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        Ready
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                        <AlertCircle className="h-3 w-3" />
                        {doc.processingStatus}
                      </span>
                    )}
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>

        {/* Corpus Breakdown */}
        <section className="rounded-xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900">
          <h2 className="mb-4 text-sm font-semibold text-ink-900 dark:text-white">
            Corpus by Document Type
          </h2>
          {docTypeEntries.length === 0 ? (
            <p className="text-sm text-ink-500 dark:text-ink-400">No documents to categorize yet.</p>
          ) : (
            <div className="space-y-3">
              {docTypeEntries.map(([type, count]) => (
                <div key={type}>
                  <div className="mb-1 flex items-center justify-between text-xs">
                    <span className="capitalize font-medium text-ink-700 dark:text-ink-300">
                      {type}
                    </span>
                    <span className="text-ink-500 dark:text-ink-400">{count}</span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-ink-100 dark:bg-ink-800">
                    <div
                      className="h-2 rounded-full bg-brand-600"
                      style={{ width: `${Math.round((count / maxTypeCount) * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-6 border-t border-ink-200 pt-4 text-xs dark:border-ink-800">
            <div className="font-medium text-ink-700 dark:text-ink-300 mb-2">Active Configuration</div>
            <div className="space-y-1.5 text-ink-600 dark:text-ink-400">
              <div className="flex justify-between">
                <span>LLM Model</span>
                <span className="font-mono">{runtimeStatus.geminiModel}</span>
              </div>
              <div className="flex justify-between">
                <span>Embeddings</span>
                <span className="font-mono">{runtimeStatus.embeddingModel}</span>
              </div>
              <div className="flex justify-between">
                <span>PDF Processor</span>
                <span className="font-mono">{runtimeStatus.pdfProcessorMode}</span>
              </div>
              <div className="flex justify-between">
                <span>Gemini API</span>
                <span>{runtimeStatus.geminiConfigured ? 'Configured' : 'Not configured'}</span>
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Recent Searches & Activity */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900">
          <h2 className="mb-3 text-sm font-semibold text-ink-900 dark:text-white">
            Recent Search History
          </h2>
          {recentSearches.length === 0 ? (
            <p className="text-sm text-ink-500 dark:text-ink-400">No searches executed yet.</p>
          ) : (
            <ul className="space-y-2.5 text-sm">
              {recentSearches.map((item) => (
                <li
                  key={item.id}
                  className="flex items-center justify-between rounded-lg bg-ink-50 px-3 py-2 dark:bg-ink-950/60"
                >
                  <span className="truncate font-medium text-ink-800 dark:text-ink-200">
                    &ldquo;{item.queryText}&rdquo;
                  </span>
                  <span className="ml-3 shrink-0 text-xs text-ink-500 dark:text-ink-400">
                    {item.metadata?.resultCount ?? 0} hits
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="rounded-xl border border-ink-200 bg-white p-5 dark:border-ink-800 dark:bg-ink-900">
          <h2 className="mb-3 text-sm font-semibold text-ink-900 dark:text-white">
            Recent Activity Log
          </h2>
          {recentActivity.length === 0 ? (
            <p className="text-sm text-ink-500 dark:text-ink-400">No activity recorded yet.</p>
          ) : (
            <ul className="space-y-2.5 text-sm">
              {recentActivity.slice(0, 6).map((act) => (
                <li key={act.id} className="flex items-start gap-2.5">
                  <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-400" />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-ink-800 dark:text-ink-200">{act.summary}</div>
                    <div className="text-[11px] text-ink-500 dark:text-ink-400">
                      {new Date(act.createdAt).toLocaleString()}
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
