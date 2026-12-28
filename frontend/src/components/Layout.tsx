import React, { useState } from 'react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  FileText,
  Search,
  MessageSquareText,
  GitCompareArrows,
  Scale,
  LogOut,
  Moon,
  Sun,
  Menu,
  X,
  AlertTriangle
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';

const navItems = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/documents', label: 'Documents', icon: FileText },
  { to: '/search', label: 'Hybrid Search', icon: Search },
  { to: '/assistant', label: 'AI Assistant', icon: MessageSquareText },
  { to: '/compare', label: 'Compare Docs', icon: GitCompareArrows }
];

export function Layout(): React.ReactElement {
  const { user, readiness, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    logout();
    navigate('/auth');
  };

  const sidebarContent = (
    <div className="flex h-full flex-col bg-white dark:bg-ink-900 border-r border-ink-200 dark:border-ink-800">
      <div className="flex items-center justify-between px-5 py-4 border-b border-ink-200 dark:border-ink-800">
        <div className="flex items-center gap-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-700 text-white">
            <Scale className="h-4.5 w-4.5" />
          </div>
          <div>
            <div className="font-serif text-base font-semibold tracking-tight text-ink-900 dark:text-white">
              LexiSearch
            </div>
            <div className="text-[11px] text-ink-500 dark:text-ink-400">
              Legal Research AI
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded p-1 text-ink-500 hover:bg-ink-100 lg:hidden dark:text-ink-400 dark:hover:bg-ink-800"
          aria-label="Close navigation menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 space-y-1 px-3 py-4" aria-label="Main navigation">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={() => setMobileOpen(false)}
              className={({ isActive }) =>
                `flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-brand-50 text-brand-700 dark:bg-brand-900/40 dark:text-brand-100'
                    : 'text-ink-600 hover:bg-ink-100 hover:text-ink-900 dark:text-ink-400 dark:hover:bg-ink-800 dark:hover:text-ink-100'
                }`
              }
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span>{item.label}</span>
            </NavLink>
          );
        })}
      </nav>

      {readiness && (
        <div className="mx-3 mb-3 rounded-lg border border-ink-200 bg-ink-50 p-3 text-xs dark:border-ink-800 dark:bg-ink-950/60">
          <div className="mb-1.5 font-medium text-ink-700 dark:text-ink-300">Engine Status</div>
          <div className="space-y-1 text-ink-600 dark:text-ink-400">
            <div className="flex items-center justify-between">
              <span>Search</span>
              <span className="font-mono text-[11px]">{readiness.engines.searchBackend}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Vectors</span>
              <span className="font-mono text-[11px]">{readiness.engines.vectorBackend}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Gemini AI</span>
              <span
                className={`font-medium ${
                  readiness.engines.geminiConfigured
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-amber-600 dark:text-amber-400'
                }`}
              >
                {readiness.engines.geminiConfigured ? 'Ready' : 'Key missing'}
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="border-t border-ink-200 p-3 dark:border-ink-800">
        <div className="mb-2 flex items-center justify-between px-2">
          <div className="min-w-0">
            <div className="truncate text-sm font-medium text-ink-900 dark:text-white">
              {user?.name}
            </div>
            <div className="truncate text-xs text-ink-500 dark:text-ink-400">
              {user?.email}
            </div>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-lg p-1.5 text-ink-500 hover:bg-ink-100 hover:text-ink-900 dark:text-ink-400 dark:hover:bg-ink-800 dark:hover:text-white"
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
          >
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-ink-600 hover:bg-ink-100 hover:text-red-600 dark:text-ink-400 dark:hover:bg-ink-800 dark:hover:text-red-400"
        >
          <LogOut className="h-4 w-4" />
          <span>Sign out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-ink-50 text-ink-900 dark:bg-ink-950 dark:text-ink-100">
      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 lg:block lg:sticky lg:top-0 lg:h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-ink-950/50 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 w-64 max-w-[80vw] h-full">{sidebarContent}</aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex items-center justify-between border-b border-ink-200 bg-white/95 px-4 py-3 backdrop-blur lg:hidden dark:border-ink-800 dark:bg-ink-900/95">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg p-1.5 text-ink-600 hover:bg-ink-100 dark:text-ink-300 dark:hover:bg-ink-800"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="font-serif text-base font-semibold text-ink-900 dark:text-white">
              LexiSearch
            </span>
          </div>
          <button
            type="button"
            onClick={toggleTheme}
            className="rounded-lg p-1.5 text-ink-500 hover:bg-ink-100 dark:text-ink-400 dark:hover:bg-ink-800"
            aria-label="Toggle theme"
          >
            {theme === 'light' ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
          </button>
        </header>

        <div className="flex items-center gap-2 border-b border-amber-200/70 bg-amber-50/80 px-4 py-2 text-xs text-amber-900 lg:px-8 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
          <span>
            Educational legal research platform only. AI-generated outputs and summaries do not
            constitute professional legal advice. Verify all citations against primary sources.
          </span>
        </div>

        <main className="mx-auto w-full max-w-7xl flex-1 p-4 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
