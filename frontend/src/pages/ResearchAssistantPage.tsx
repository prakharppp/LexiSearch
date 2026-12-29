import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Send,
  Plus,
  Trash2,
  Loader2,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  AlertTriangle,
  MessageSquare
} from 'lucide-react';
import { apiClient, resolveDocumentId } from '../api/client';
import type {
  ChatMessage,
  ConversationListItem,
  LegalDocumentSummary,
  VerifiedCitation
} from '../types/api';

function CitationCard({ citation }: { citation: VerifiedCitation }) {
  const [expanded, setExpanded] = useState(false);
  const [showFullChunk, setShowFullChunk] = useState(false);

  const pageLabel =
    citation.pageStart && citation.pageEnd && citation.pageEnd > citation.pageStart
      ? `p. ${citation.pageNumber} (chunk pp. ${citation.pageStart}–${citation.pageEnd})`
      : `p. ${citation.pageNumber}`;

  const hasLongerExcerpt =
    Boolean(citation.fullExcerpt) &&
    citation.fullExcerpt!.trim().length > citation.quote.trim().length + 20;

  return (
    <div className="rounded-lg border border-ink-200 bg-ink-50 dark:border-ink-700 dark:bg-ink-900/90">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs"
      >
        <div className="flex min-w-0 items-center gap-2">
          <span className="shrink-0 rounded bg-brand-700 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-white">
            {citation.citationId}
          </span>
          <span className="truncate font-medium text-ink-900 dark:text-ink-100">
            {citation.documentTitle}
          </span>
          <span className="shrink-0 text-ink-600 dark:text-ink-300">{pageLabel}</span>
          {citation.verified && (
            <span
              className="hidden shrink-0 items-center gap-0.5 text-emerald-700 sm:inline-flex dark:text-emerald-300"
              title="Quotation matched against the retrieved document chunk. Always verify factual conclusions against the full excerpt."
            >
              <ShieldCheck className="h-3 w-3" /> Quote Verified
            </span>
          )}
        </div>
        {expanded ? (
          <ChevronUp className="h-3.5 w-3.5 shrink-0 text-ink-400" />
        ) : (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-400" />
        )}
      </button>
      {expanded && (
        <div className="space-y-2 border-t border-ink-200 px-3 py-2.5 text-xs dark:border-ink-700">
          {citation.sectionHeading && (
            <div className="font-medium text-ink-700 dark:text-ink-200">
              {citation.sectionHeading}
            </div>
          )}
          <blockquote className="whitespace-pre-wrap border-l-2 border-brand-600 pl-2.5 font-serif leading-relaxed italic text-ink-800 dark:border-brand-400 dark:text-ink-100">
            &ldquo;{showFullChunk && citation.fullExcerpt ? citation.fullExcerpt : citation.quote}&rdquo;
          </blockquote>
          {hasLongerExcerpt && (
            <button
              type="button"
              onClick={() => setShowFullChunk((prev) => !prev)}
              className="text-[11px] font-medium text-brand-700 hover:underline dark:text-brand-300"
            >
              {showFullChunk ? 'Show quoted passage only' : 'Show complete source chunk'}
            </button>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-600 dark:text-ink-300">
            <span>
              {citation.relevanceReason}
              {citation.quoteMatchMethod && (
                <span className="ml-1.5 rounded bg-ink-200/80 px-1.5 py-0.5 font-mono text-[10px] text-ink-700 dark:bg-ink-800 dark:text-ink-200">
                  match: {citation.quoteMatchMethod}
                </span>
              )}
            </span>
            <Link
              to={`/documents/${citation.documentId}`}
              className="shrink-0 font-medium text-brand-700 hover:underline dark:text-brand-300"
            >
              View doc
            </Link>
          </div>
          <div className="text-[10px] text-ink-500 dark:text-ink-400">
            Verification checks quotation provenance only — confirm legal reasoning against the complete excerpt above.
          </div>
        </div>
      )}
    </div>
  );
}

export function ResearchAssistantPage(): React.ReactElement {
  const [conversations, setConversations] = useState<ConversationListItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [docs, setDocs] = useState<LegalDocumentSummary[]>([]);
  const [scopedDocIds, setScopedDocIds] = useState<string[]>([]);
  const [question, setQuestion] = useState('');
  const [asking, setAsking] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!asking) {
      setElapsedSec(0);
      return;
    }
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [asking]);

  useEffect(() => {
    void apiClient.listConversations().then((r) => setConversations(r.conversations)).catch(() => {});
    void apiClient
      .listDocuments({ status: 'ready', limit: 50 })
      .then((r) => setDocs(r.items))
      .catch(() => {});
  }, []);

  const openConversation = async (id: string) => {
    setError('');
    try {
      const res = await apiClient.getConversation(id);
      setActiveConvId(res.conversation.id);
      setMessages(res.conversation.messages);
      setScopedDocIds(res.conversation.documentIds);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load conversation');
    }
  };

  const handleNewChat = () => {
    setActiveConvId(null);
    setMessages([]);
    setError('');
  };

  const handleDeleteConv = async (id: string) => {
    try {
      await apiClient.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConvId === id) {
        handleNewChat();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete conversation');
    }
  };

  const toggleScopedDoc = (id: string) => {
    setScopedDocIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleAsk = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (trimmed.length < 3 || asking) return;

    setAsking(true);
    setError('');
    const optimisticUser: ChatMessage = {
      role: 'user',
      content: trimmed,
      createdAt: new Date().toISOString()
    };
    setMessages((prev) => [...prev, optimisticUser]);
    setQuestion('');

    try {
      const res = await apiClient.askResearch({
        question: trimmed,
        conversationId: activeConvId ?? undefined,
        documentIds: scopedDocIds.length > 0 ? scopedDocIds : undefined
      });
      setActiveConvId(res.conversationId);
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: res.answer,
          citations: res.citations,
          verificationSummary: res.verificationSummary,
          insufficientEvidence: res.insufficientEvidence,
          confidenceNote: res.confidenceNote,
          retrievedChunkCount: res.retrievedPassages.length,
          model: res.model,
          totalTokens: res.totalTokens,
          createdAt: new Date().toISOString()
        }
      ]);
      const listRes = await apiClient.listConversations();
      setConversations(listRes.conversations);
    } catch (err) {
      setMessages((prev) => prev.slice(0, -1));
      setQuestion(trimmed);
      setError(err instanceof Error ? err.message : 'Unable to generate response');
    } finally {
      setAsking(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
      {/* Conversations Sidebar */}
      <aside className="space-y-4 lg:col-span-1">
        <button
          type="button"
          onClick={handleNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-700 px-3.5 py-2.5 text-sm font-medium text-white hover:bg-brand-800"
        >
          <Plus className="h-4 w-4" />
          New Research Thread
        </button>

        <div className="rounded-xl border border-ink-200 bg-white p-3 dark:border-ink-800 dark:bg-ink-900">
          <div className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-ink-500 dark:text-ink-400">
            History
          </div>
          {conversations.length === 0 ? (
            <p className="px-1 py-2 text-xs text-ink-500">No saved conversations yet.</p>
          ) : (
            <ul className="space-y-1">
              {conversations.map((conv) => (
                <li
                  key={conv.id}
                  className={`group flex items-center justify-between rounded-lg px-2 py-2 text-xs ${
                    activeConvId === conv.id
                      ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-200'
                      : 'text-ink-700 hover:bg-ink-100 dark:text-ink-300 dark:hover:bg-ink-800'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => void openConversation(conv.id)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <MessageSquare className="h-3.5 w-3.5 shrink-0" />
                    <span className="truncate font-medium">{conv.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteConv(conv.id)}
                    className="ml-1 hidden p-0.5 text-ink-400 hover:text-red-600 group-hover:block"
                    aria-label="Delete conversation"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-xl border border-ink-200 bg-white p-3 dark:border-ink-800 dark:bg-ink-900">
          <div className="mb-2 px-1 text-xs font-semibold uppercase tracking-wider text-ink-500 dark:text-ink-400">
            Scope Sources ({scopedDocIds.length || 'All'})
          </div>
          {docs.length === 0 ? (
            <p className="px-1 text-xs text-ink-500">Upload PDFs to scope queries.</p>
          ) : (
            <div className="max-h-52 space-y-1 overflow-y-auto">
              {docs.map((doc) => {
                const id = resolveDocumentId(doc);
                return (
                  <label
                    key={id}
                    className="flex cursor-pointer items-center gap-2 rounded px-1.5 py-1 text-xs hover:bg-ink-50 dark:hover:bg-ink-800"
                  >
                    <input
                      type="checkbox"
                      checked={scopedDocIds.includes(id)}
                      onChange={() => toggleScopedDoc(id)}
                      className="rounded border-ink-300 text-brand-600"
                    />
                    <span className="truncate text-ink-700 dark:text-ink-300">{doc.title}</span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      </aside>

      {/* Main Chat Pane */}
      <section className="flex min-h-[600px] flex-col rounded-xl border border-ink-200 bg-white lg:col-span-3 dark:border-ink-800 dark:bg-ink-900">
        <div className="border-b border-ink-200 px-5 py-3.5 dark:border-ink-800">
          <h1 className="font-serif text-lg font-semibold text-ink-900 dark:text-white">
            AI Legal Research Assistant
          </h1>
          <p className="text-xs text-ink-500 dark:text-ink-400">
            Answers are grounded strictly in retrieved document excerpts with automated citation verification.
          </p>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {messages.length === 0 ? (
            <div className="mx-auto max-w-lg py-12 text-center">
              <h2 className="font-serif text-lg font-medium text-ink-900 dark:text-white">
                Ask a source-grounded legal question
              </h2>
              <p className="mt-1 text-sm text-ink-500 dark:text-ink-400">
                Try asking about holdings, statutory provisions, contractual caps, or evidentiary requirements across your uploaded PDFs.
              </p>
              <div className="mt-5 grid gap-2 text-left text-xs">
                {[
                  'What four-part proportionality standard applies under Article 21?',
                  'What is the limitation of liability cap and notice-and-cure period?',
                  'What integrity certificate is required for secondary electronic records?'
                ].map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setQuestion(sample)}
                    className="rounded-lg border border-ink-200 bg-ink-50 px-3.5 py-2.5 text-ink-700 hover:border-brand-400 hover:bg-brand-50/50 dark:border-ink-700 dark:bg-ink-950/60 dark:text-ink-300"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={idx}
                className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                <div
                  className={`max-w-3xl rounded-xl px-4 py-3 text-sm ${
                    msg.role === 'user'
                      ? 'bg-brand-700 text-white'
                      : 'w-full border border-ink-200 bg-white text-ink-800 dark:border-ink-800 dark:bg-ink-950/40 dark:text-ink-200'
                  }`}
                >
                  {msg.insufficientEvidence && (
                    <div className="mb-2.5 flex items-center gap-1.5 rounded-lg bg-amber-50 px-2.5 py-1.5 text-xs font-medium text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Insufficient evidence in uploaded documents
                    </div>
                  )}

                  <div className="whitespace-pre-wrap leading-relaxed">{msg.content}</div>

                  {msg.role === 'assistant' && msg.citations && msg.citations.length > 0 && (
                    <div className="mt-4 space-y-2 border-t border-ink-100 pt-3 dark:border-ink-800">
                      <div className="flex items-center justify-between text-[11px] font-medium text-ink-500 dark:text-ink-400">
                        <span>Verified Citations ({msg.citations.length})</span>
                        {msg.verificationSummary && msg.verificationSummary.rejectedCount > 0 && (
                          <span className="text-amber-600 dark:text-amber-400">
                            {msg.verificationSummary.rejectedCount} unverified claim(s) removed
                          </span>
                        )}
                      </div>
                      {msg.citations.map((c) => (
                        <CitationCard key={`${c.citationId}-${c.chunkId}`} citation={c} />
                      ))}
                    </div>
                  )}

                  {msg.role === 'assistant' && (msg.confidenceNote || msg.latencyMs !== undefined) && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-500 dark:text-ink-300">
                      <span>{msg.confidenceNote ? `Note: ${msg.confidenceNote}` : ''}</span>
                      {msg.latencyMs !== undefined && (
                        <span className="font-mono text-[10px] text-ink-500 dark:text-ink-400">
                          {msg.model} · {(msg.latencyMs / 1000).toFixed(1)}s
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))
          )}

          {asking && (
            <div className="flex items-center gap-2 text-sm text-ink-600 dark:text-ink-300">
              <Loader2 className="h-4 w-4 animate-spin text-brand-600 dark:text-brand-400" />
              Retrieving passages and verifying citations... ({elapsedSec}s)
            </div>
          )}
        </div>

        {error && (
          <div className="mx-5 mb-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}

        <form
          onSubmit={handleAsk}
          className="flex gap-2 border-t border-ink-200 p-4 dark:border-ink-800"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask a question grounded in your uploaded legal PDFs..."
            className="flex-1 rounded-lg border border-ink-300 bg-white px-3.5 py-2.5 text-sm focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600 dark:border-ink-700 dark:bg-ink-950 dark:text-white"
          />
          <button
            type="submit"
            disabled={asking || question.trim().length < 3}
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-brand-800 disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            Ask
          </button>
        </form>
      </section>
    </div>
  );
}
