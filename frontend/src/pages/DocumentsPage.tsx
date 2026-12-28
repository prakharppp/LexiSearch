import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Upload,
  FileText,
  Trash2,
  Loader2,
  CheckCircle2,
  AlertCircle,
  Search,
  RefreshCw
} from 'lucide-react';
import { apiClient, resolveDocumentId } from '../api/client';
import type { LegalDocumentSummary, LegalDocumentType } from '../types/api';

const DOC_TYPES: LegalDocumentType[] = [
  'judgment',
  'statute',
  'contract',
  'regulation',
  'brief',
  'other'
];

export function DocumentsPage(): React.ReactElement {
  const [docs, setDocs] = useState<LegalDocumentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchFilter, setSearchFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');

  // Upload state
  const [showUpload, setShowUpload] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [documentType, setDocumentType] = useState<LegalDocumentType | ''>('');
  const [jurisdiction, setJurisdiction] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiClient.listDocuments({
        search: searchFilter.trim() || undefined,
        documentType: typeFilter || undefined,
        limit: 50
      });
      setDocs(res.items);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load documents');
    } finally {
      setLoading(false);
    }
  }, [searchFilter, typeFilter]);

  useEffect(() => {
    void loadDocuments();
  }, [loadDocuments]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      setUploadError('Please select a PDF file to upload.');
      return;
    }
    setUploading(true);
    setUploadError('');
    try {
      await apiClient.uploadDocument({
        file: selectedFile,
        title: title.trim() || undefined,
        documentType: documentType || undefined,
        jurisdiction: jurisdiction.trim() || undefined
      });
      setSelectedFile(null);
      setTitle('');
      setDocumentType('');
      setJurisdiction('');
      setShowUpload(false);
      await loadDocuments();
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: string, docTitle: string) => {
    if (!window.confirm(`Delete "${docTitle}" and all its indexed chunks?`)) return;
    setDeletingId(id);
    try {
      await apiClient.deleteDocument(id);
      setDocs((prev) => prev.filter((d) => resolveDocumentId(d) !== id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete document');
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-ink-900 dark:text-white">
            Document Library
          </h1>
          <p className="mt-1 text-sm text-ink-500 dark:text-ink-400">
            Upload legal PDFs for page-preserving extraction, chunking, and hybrid search indexing.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void loadDocuments()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-ink-300 bg-white px-3 py-2 text-sm text-ink-700 hover:bg-ink-50 dark:border-ink-700 dark:bg-ink-900 dark:text-ink-200 dark:hover:bg-ink-800"
          >
            <RefreshCw className="h-4 w-4" />
            Refresh
          </button>
          <button
            type="button"
            onClick={() => setShowUpload((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800"
          >
            <Upload className="h-4 w-4" />
            Upload PDF
          </button>
        </div>
      </div>

      {/* Upload Form Panel */}
      {showUpload && (
        <form
          onSubmit={handleUpload}
          className="rounded-xl border border-ink-200 bg-white p-5 shadow-sm dark:border-ink-800 dark:bg-ink-900"
        >
          <h2 className="mb-4 text-sm font-semibold text-ink-900 dark:text-white">
            Upload Legal PDF
          </h2>
          {uploadError && (
            <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
              {uploadError}
            </div>
          )}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <label className="mb-1 block text-xs font-medium text-ink-700 dark:text-ink-300">
                PDF File (.pdf)
              </label>
              <input
                type="file"
                accept="application/pdf,.pdf"
                required
                onChange={(e) => setSelectedFile(e.target.files?.[0] ?? null)}
                className="block w-full rounded-lg border border-ink-300 bg-white px-3 py-2 text-sm text-ink-700 file:mr-4 file:rounded file:border-0 file:bg-brand-50 file:px-3 file:py-1 file:text-xs file:font-medium file:text-brand-700 dark:border-ink-700 dark:bg-ink-950 dark:text-ink-200"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-ink-700 dark:text-ink-300">
                Document Title (optional — auto-inferred if blank)
              </label>
              <input
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Citizens Rights Forum v. Union Ministry"
                className="w-full rounded-lg border border-ink-300 bg-white px-3 py-2 text-sm dark:border-ink-700 dark:bg-ink-950 dark:text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-700 dark:text-ink-300">
                  Type (optional)
                </label>
                <select
                  value={documentType}
                  onChange={(e) => setDocumentType(e.target.value as LegalDocumentType | '')}
                  className="w-full rounded-lg border border-ink-300 bg-white px-3 py-2 text-sm capitalize dark:border-ink-700 dark:bg-ink-950 dark:text-white"
                >
                  <option value="">Auto-detect</option>
                  {DOC_TYPES.map((t) => (
                    <option key={t} value={t} className="capitalize">
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-ink-700 dark:text-ink-300">
                  Jurisdiction
                </label>
                <input
                  type="text"
                  value={jurisdiction}
                  onChange={(e) => setJurisdiction(e.target.value)}
                  placeholder="e.g., Supreme Court"
                  className="w-full rounded-lg border border-ink-300 bg-white px-3 py-2 text-sm dark:border-ink-700 dark:bg-ink-950 dark:text-white"
                />
              </div>
            </div>
          </div>
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowUpload(false)}
              className="rounded-lg border border-ink-300 px-3.5 py-2 text-sm text-ink-700 hover:bg-ink-50 dark:border-ink-700 dark:text-ink-300 dark:hover:bg-ink-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={uploading}
              className="inline-flex items-center gap-2 rounded-lg bg-brand-700 px-4 py-2 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-60"
            >
              {uploading && <Loader2 className="h-4 w-4 animate-spin" />}
              <span>{uploading ? 'Processing PDF...' : 'Upload & Index'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Filter Bar */}
      <div className="flex flex-col gap-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-400" />
          <input
            type="text"
            value={searchFilter}
            onChange={(e) => setSearchFilter(e.target.value)}
            placeholder="Filter documents by title..."
            className="w-full rounded-lg border border-ink-300 bg-white py-2 pl-9 pr-3 text-sm focus:border-brand-600 focus:outline-none dark:border-ink-700 dark:bg-ink-900 dark:text-white"
          />
        </div>
        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="rounded-lg border border-ink-300 bg-white px-3 py-2 text-sm capitalize dark:border-ink-700 dark:bg-ink-900 dark:text-white"
        >
          <option value="">All types</option>
          {DOC_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Table */}
      {loading ? (
        <div className="flex h-48 items-center justify-center text-sm text-ink-500">
          <Loader2 className="mr-2 h-5 w-5 animate-spin text-brand-600" />
          Loading documents...
        </div>
      ) : docs.length === 0 ? (
        <div className="rounded-xl border border-dashed border-ink-300 bg-white p-12 text-center dark:border-ink-700 dark:bg-ink-900">
          <FileText className="mx-auto h-10 w-10 text-ink-400" />
          <h3 className="mt-3 text-sm font-semibold text-ink-900 dark:text-white">
            No documents found
          </h3>
          <p className="mt-1 text-sm text-ink-500 dark:text-ink-400">
            Upload a judgment, statute, or contract PDF to populate your research workspace.
          </p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-ink-200 bg-white dark:border-ink-800 dark:bg-ink-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-ink-200 bg-ink-50 text-xs uppercase tracking-wider text-ink-500 dark:border-ink-800 dark:bg-ink-950/60 dark:text-ink-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Document</th>
                  <th className="px-4 py-3 font-medium">Type</th>
                  <th className="px-4 py-3 font-medium">Size</th>
                  <th className="px-4 py-3 font-medium">Index Status</th>
                  <th className="px-4 py-3 font-medium">Processing</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100 dark:divide-ink-800">
                {docs.map((doc) => {
                  const id = resolveDocumentId(doc);
                  return (
                    <tr key={id} className="hover:bg-ink-50/60 dark:hover:bg-ink-800/30">
                      <td className="px-4 py-3">
                        <Link
                          to={`/documents/${id}`}
                          className="font-medium text-ink-900 hover:text-brand-700 dark:text-white dark:hover:text-brand-400"
                        >
                          {doc.title}
                        </Link>
                        <div className="text-xs text-ink-500 dark:text-ink-400">
                          {doc.originalFilename}
                          {doc.jurisdiction ? ` · ${doc.jurisdiction}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 capitalize text-ink-600 dark:text-ink-300">
                        {doc.documentType}
                      </td>
                      <td className="px-4 py-3 text-xs text-ink-600 dark:text-ink-400">
                        {doc.pageCount} pg · {doc.chunkCount} chunks
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5 text-[11px]">
                          <span
                            className={`rounded px-1.5 py-0.5 font-medium ${
                              doc.indexStatus.lexical === 'indexed'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-ink-100 text-ink-600 dark:bg-ink-800 dark:text-ink-400'
                            }`}
                          >
                            Lexical: {doc.indexStatus.lexical}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-medium ${
                              doc.indexStatus.vector === 'indexed'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                            }`}
                          >
                            Vector: {doc.indexStatus.vector}
                          </span>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        {doc.processingStatus === 'ready' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Ready
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 dark:text-amber-400">
                            <AlertCircle className="h-3.5 w-3.5" />
                            {doc.processingStatus}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => void handleDelete(id, doc.title)}
                          disabled={deletingId === id}
                          className="rounded p-1.5 text-ink-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50 dark:hover:bg-red-950/40 dark:hover:text-red-400"
                          aria-label={`Delete ${doc.title}`}
                        >
                          {deletingId === id ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Trash2 className="h-4 w-4" />
                          )}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
