import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Loader2,
  Search,
  Settings,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { Language, NavTab } from '../types/garage';
import {
  downloadUserGuidePDF,
  getUserGuideContent,
  type GuideCategoryId,
} from '../lib/userGuideData';

const EMBLEM_IMG = '/pwa-192x192.png';

interface UserGuideViewProps {
  lang: Language;
  garageName?: string;
  onNavigate?: (tab: NavTab) => void;
  onClose?: () => void;
  onToast?: (msg: string) => void;
}

export const UserGuideView: React.FC<UserGuideViewProps> = ({
  lang,
  garageName = '',
  onNavigate,
  onClose,
  onToast,
}) => {
  const content = useMemo(() => getUserGuideContent(lang), [lang]);
  const [category, setCategory] = useState<GuideCategoryId>('all');
  const [query, setQuery] = useState('');
  const [pdfBusy, setPdfBusy] = useState(false);

  // Default open the Getting Started & first Settings item for instant scannability
  const [openIds, setOpenIds] = useState<Record<string, boolean>>({
    'login-methods': true,
    'setting-profile': true,
    'setting-locker': true,
    'setting-staff': true,
  });

  const normalizedQuery = query.trim().toLowerCase();

  const filteredSections = useMemo(() => {
    return content.sections
      .filter((sec) => category === 'all' || sec.category === category)
      .map((sec) => {
        if (!normalizedQuery) return sec;
        const secMatch =
          sec.title.toLowerCase().includes(normalizedQuery) ||
          sec.subtitle.toLowerCase().includes(normalizedQuery);
        if (secMatch) return sec;
        const matchedItems = sec.items.filter((item) => {
          const hay = [
            item.title,
            item.desc,
            item.badge || '',
            ...(item.steps || []),
          ]
            .join(' ')
            .toLowerCase();
          return hay.includes(normalizedQuery);
        });
        return { ...sec, items: matchedItems };
      })
      .filter((sec) => sec.items.length > 0);
  }, [content.sections, category, normalizedQuery]);

  const allVisibleItemIds = useMemo(
    () => filteredSections.flatMap((s) => s.items.map((i) => i.id)),
    [filteredSections]
  );

  const toggleItem = (id: string) => {
    setOpenIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleExpandAll = () => {
    const next: Record<string, boolean> = { ...openIds };
    allVisibleItemIds.forEach((id) => {
      next[id] = true;
    });
    setOpenIds(next);
  };

  const handleCollapseAll = () => {
    const next: Record<string, boolean> = { ...openIds };
    allVisibleItemIds.forEach((id) => {
      next[id] = false;
    });
    setOpenIds(next);
  };

  const handleDownloadPdf = async () => {
    if (pdfBusy) return;
    setPdfBusy(true);
    try {
      await downloadUserGuidePDF(lang, garageName);
      onToast?.(
        lang === 'hi'
          ? 'User Guide PDF सफलतापूर्वक डाउनलोड हो गया!'
          : 'User Guide PDF downloaded successfully!'
      );
    } catch {
      onToast?.(
        lang === 'hi'
          ? 'PDF तैयार नहीं हो सका। कृपया फिर प्रयास करें।'
          : 'Could not generate PDF. Please try again.'
      );
    } finally {
      setPdfBusy(false);
    }
  };

  const showChecklist =
    !normalizedQuery && (category === 'all' || category === 'basics');

  return (
    <div className="space-y-4 max-w-4xl mx-auto pb-8">
      {/* Branded Header + Download PDF Button */}
      <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs">
        <div className="bg-blue-700 px-5 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src={EMBLEM_IMG}
              alt="GK Auto Ledger"
              className="w-13 h-13 rounded-2xl object-cover border-2 border-white/30 shadow-sm shrink-0"
            />
            <div className="min-w-0 text-white">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight leading-tight">
                  {content.heroTitle}
                </h2>
                <span className="text-[11px] font-semibold bg-white/20 text-white px-2 py-0.5 rounded-md">
                  {content.versionLabel}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-blue-100 mt-1 leading-relaxed">
                {content.heroSubtitle}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={pdfBusy}
              onClick={handleDownloadPdf}
              className="inline-flex items-center justify-center gap-2 h-11 px-4 rounded-xl bg-white hover:bg-blue-50 text-blue-800 font-bold text-xs sm:text-sm shadow-sm shrink-0 cursor-pointer disabled:opacity-70 transition-colors"
            >
              {pdfBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              <span>{pdfBusy ? (lang === 'hi' ? 'बन रहा है...' : 'Generating...') : content.downloadPdfLabel}</span>
            </button>
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label={lang === 'hi' ? 'बंद करें' : 'Close'}
                title={lang === 'hi' ? 'बंद करें' : 'Close'}
                className="inline-flex items-center justify-center w-11 h-11 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 cursor-pointer shrink-0 transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Search & Category Controls */}
        <div className="p-4 space-y-3 border-t border-slate-100 dark:border-slate-800">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={content.searchPlaceholder}
              className="w-full h-11 pl-10 pr-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-[#0B0F19] text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                aria-label="Clear search"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 max-w-full">
              {content.categories.map((cat) => {
                const active = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategory(cat.id)}
                    className={`h-8 px-3 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors border ${
                      active
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {cat.label}
                  </button>
                );
              })}
            </div>

            {allVisibleItemIds.length > 0 && (
              <div className="flex items-center gap-2 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={handleExpandAll}
                  className="text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
                >
                  {content.expandAllLabel}
                </button>
                <span className="text-slate-300 dark:text-slate-600">·</span>
                <button
                  type="button"
                  onClick={handleCollapseAll}
                  className="text-slate-600 dark:text-slate-400 hover:underline cursor-pointer"
                >
                  {content.collapseAllLabel}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Quick 5-Step Setup Checklist */}
      {showChecklist && (
        <div className="rounded-2xl bg-blue-50/80 dark:bg-blue-950/30 border border-blue-200 dark:border-blue-900/70 p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-blue-900 dark:text-blue-200">
            <ShieldCheck className="w-5 h-5 shrink-0 text-blue-700 dark:text-blue-400" />
            <h3 className="text-sm sm:text-base font-bold">
              {content.quickChecklistTitle}
            </h3>
          </div>
          <ol className="space-y-2">
            {content.quickChecklist.map((step, idx) => (
              <li
                key={step}
                className="flex items-start gap-2.5 text-xs sm:text-sm text-slate-800 dark:text-slate-200 leading-relaxed"
              >
                <span className="w-5 h-5 rounded-md bg-blue-700 text-white text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                  {idx + 1}
                </span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </div>
      )}

      {/* Filtered Guide Sections */}
      {filteredSections.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 py-12 px-4 text-center space-y-2">
          <BookOpen className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
          <p className="text-sm text-slate-500 dark:text-slate-400">
            {content.noResultsText}
          </p>
        </div>
      ) : (
        filteredSections.map((section) => (
          <section
            key={section.id}
            className="rounded-2xl bg-white dark:bg-[#131A26] border border-slate-200 dark:border-slate-800 overflow-hidden shadow-xs"
          >
            <div className="px-4 sm:px-5 py-4 bg-slate-50/90 dark:bg-slate-900/60 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100">
                  {section.title}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {section.subtitle}
                </p>
              </div>
              {section.category === 'settings' && onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold cursor-pointer shrink-0"
                >
                  <Settings className="w-3.5 h-3.5" />
                  <span>{content.openSettingsLabel}</span>
                </button>
              )}
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {section.items.map((item) => {
                const isOpen = normalizedQuery ? true : Boolean(openIds[item.id]);
                return (
                  <div key={item.id}>
                    <button
                      type="button"
                      onClick={() => toggleItem(item.id)}
                      className="w-full px-4 sm:px-5 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/40 cursor-pointer transition-colors"
                    >
                      <div className="flex items-center gap-2 flex-wrap min-w-0">
                        <span className="text-sm font-bold text-slate-900 dark:text-slate-100">
                          {item.title}
                        </span>
                        {item.badge && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60">
                            {item.badge}
                          </span>
                        )}
                      </div>
                      {isOpen ? (
                        <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                    </button>

                    {isOpen && (
                      <div className="px-4 sm:px-5 pb-4 pt-0.5 space-y-2.5 text-xs sm:text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                        <p>{item.desc}</p>
                        {item.steps && item.steps.length > 0 && (
                          <ul className="space-y-1.5 pl-1">
                            {item.steps.map((st) => (
                              <li key={st} className="flex items-start gap-2">
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                                <span>{st}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </section>
        ))
      )}
    </div>
  );
};
