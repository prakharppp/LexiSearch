import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Scale, ShieldCheck, BookOpen, SearchCheck, Loader2, Moon, Sun } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

export function AuthPage(): React.ReactElement {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [organization, setOrganization] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { login, register } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      if (mode === 'login') {
        await login(email, password);
      } else {
        await register({
          name,
          email,
          password,
          organization: organization.trim() || undefined
        });
      }
      navigate('/', { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex min-h-screen bg-ink-50 dark:bg-ink-950">
      {/* Left Brand Column */}
      <div className="hidden w-1/2 flex-col justify-between bg-ink-900 p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-600">
            <Scale className="h-5 w-5" />
          </div>
          <span className="font-serif text-xl font-semibold tracking-tight">LexiSearch</span>
        </div>

        <div className="max-w-md space-y-6">
          <h1 className="font-serif text-3xl font-semibold leading-snug">
            Precision Legal Research Backed by Verifiable Citations.
          </h1>
          <p className="text-sm leading-relaxed text-ink-300">
            Upload judgments, contracts, and statutes to perform hybrid keyword and semantic
            retrieval, structured legal analysis, and citation-verified AI Q&amp;A.
          </p>
          <div className="space-y-4 pt-2 text-sm text-ink-200">
            <div className="flex items-start gap-3">
              <SearchCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-500" />
              <div>
                <div className="font-medium text-white">Hybrid Retrieval (RRF)</div>
                <div className="text-xs text-ink-400">
                  Combines lexical BM25 / Elasticsearch with semantic vector similarity.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand-500" />
              <div>
                <div className="font-medium text-white">Citation Guardrails</div>
                <div className="text-xs text-ink-400">
                  Verifies generated quotes against retrieved chunks and flags missing evidence.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-3">
              <BookOpen className="mt-0.5 h-5 w-5 shrink-0 text-brand-500" />
              <div>
                <div className="font-medium text-white">Page-Level Provenance</div>
                <div className="text-xs text-ink-400">
                  Preserves page numbers, section headings, and original PDF excerpts.
                </div>
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-ink-400">
          Educational use disclaimer: LexiSearch is a research assistant and does not provide
          professional legal advice.
        </p>
      </div>

      {/* Right Auth Form Column */}
      <div className="flex flex-1 flex-col items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md">
          <div className="mb-6 flex items-center justify-between">
            <div className="flex items-center gap-2 lg:hidden">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-700 text-white">
                <Scale className="h-4 w-4" />
              </div>
              <span className="font-serif text-lg font-semibold text-ink-900 dark:text-white">
                LexiSearch
              </span>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="ml-auto rounded-lg border border-ink-200 p-2 text-ink-600 hover:bg-ink-100 dark:border-ink-800 dark:text-ink-300 dark:hover:bg-ink-800"
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>

          <div className="rounded-xl border border-ink-200 bg-white p-7 shadow-sm dark:border-ink-800 dark:bg-ink-900">
            <h2 className="font-serif text-2xl font-semibold text-ink-900 dark:text-white">
              {mode === 'login' ? 'Sign in to workspace' : 'Create researcher account'}
            </h2>
            <p className="mt-1 text-sm text-ink-500 dark:text-ink-400">
              {mode === 'login'
                ? 'Access your uploaded documents, search index, and saved conversations.'
                : 'Start researching legal PDFs with structured citations.'}
            </p>

            <div className="mt-5 grid grid-cols-2 rounded-lg bg-ink-100 p-1 text-sm dark:bg-ink-800">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`rounded-md py-1.5 font-medium transition-colors ${
                  mode === 'login'
                    ? 'bg-white text-ink-900 shadow-sm dark:bg-ink-900 dark:text-white'
                    : 'text-ink-600 hover:text-ink-900 dark:text-ink-400 dark:hover:text-white'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`rounded-md py-1.5 font-medium transition-colors ${
                  mode === 'register'
                    ? 'bg-white text-ink-900 shadow-sm dark:bg-ink-900 dark:text-white'
                    : 'text-ink-600 hover:text-ink-900 dark:text-ink-400 dark:hover:text-white'
                }`}
              >
                Register
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700 dark:border-red-900/60 dark:bg-red-950/40 dark:text-red-300"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {mode === 'register' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-700 dark:text-ink-300">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Adv. Meera Nair"
                    className="w-full rounded-lg border border-ink-300 bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600 dark:border-ink-700 dark:bg-ink-950 dark:text-white"
                  />
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-ink-700 dark:text-ink-300">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="researcher@university.edu"
                  className="w-full rounded-lg border border-ink-300 bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600 dark:border-ink-700 dark:bg-ink-950 dark:text-white"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-ink-700 dark:text-ink-300">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={mode === 'register' ? 8 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'register' ? 'Min 8 chars, letters & numbers' : 'Enter password'}
                  className="w-full rounded-lg border border-ink-300 bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600 dark:border-ink-700 dark:bg-ink-950 dark:text-white"
                />
              </div>

              {mode === 'register' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-ink-700 dark:text-ink-300">
                    Organization (optional)
                  </label>
                  <input
                    type="text"
                    value={organization}
                    onChange={(e) => setOrganization(e.target.value)}
                    placeholder="Law Clinic / University"
                    className="w-full rounded-lg border border-ink-300 bg-white px-3 py-2 text-sm focus:border-brand-600 focus:outline-none focus:ring-1 focus:ring-brand-600 dark:border-ink-700 dark:bg-ink-950 dark:text-white"
                  />
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand-700 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-brand-800 disabled:opacity-60"
              >
                {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>{mode === 'login' ? 'Sign In' : 'Create Account'}</span>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
