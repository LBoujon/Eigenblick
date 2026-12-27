import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import { t } from '../i18n';
import type { Lang } from '../types';

export interface SessionTabItem {
  id: string;
  title: string;
  dirty?: boolean;
}

interface SessionTabBarProps {
  lang: Lang;
  tabs: SessionTabItem[];
  activeId: string;
  atomCount: number;
  dirty: boolean;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onClose: (id: string) => void;
  onRename: (id: string, nextTitle: string) => void;
  onCollapse?: () => void;
}

export function SessionTabBar({
  lang,
  tabs,
  activeId,
  atomCount,
  dirty,
  onSelect,
  onAdd,
  onClose,
  onRename,
  onCollapse,
}: SessionTabBarProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollState, setScrollState] = useState({ left: false, right: false });
  const [renaming, setRenaming] = useState<{ id: string; value: string } | null>(null);

  const updateScrollState = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const left = el.scrollLeft > 2;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setScrollState((prev) =>
      prev.left === left && prev.right === right ? prev : { left, right }
    );
  }, []);

  useEffect(() => {
    updateScrollState();
    const el = scrollRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(updateScrollState);
    ro.observe(el);
    window.addEventListener('resize', updateScrollState);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', updateScrollState);
    };
  }, [tabs.length, updateScrollState]);

  // Keep active tab scrolled into view when switching or adding
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const activeEl = el.querySelector<HTMLElement>('.doc-tab.active');
    if (activeEl) {
      activeEl.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    }
    const id = window.setTimeout(updateScrollState, 180);
    return () => window.clearTimeout(id);
  }, [activeId, tabs.length, updateScrollState]);

  const commitRename = () => {
    if (!renaming) return;
    const trimmed = renaming.value.trim();
    if (trimmed) onRename(renaming.id, trimmed);
    setRenaming(null);
  };

  const showArrows = scrollState.left || scrollState.right;

  return (
    <footer className="bottom-strip" role="tablist" aria-label={t(lang, 'sessionsBarLabel')}>
      <div className="doc-tabs-wrap">
        {showArrows && (
          <button
            type="button"
            className="doc-tab-nav"
            disabled={!scrollState.left}
            title={t(lang, 'scrollTabsLeft')}
            aria-label={t(lang, 'scrollTabsLeft')}
            onClick={() => {
              scrollRef.current?.scrollBy({ left: -170, behavior: 'smooth' });
              window.setTimeout(updateScrollState, 220);
            }}
          >
            <ChevronLeft size={14} />
          </button>
        )}

        <div className="doc-tabs" ref={scrollRef} onScroll={updateScrollState}>
          {tabs.map((tab) => {
            const isActive = tab.id === activeId;
            const isRenaming = renaming?.id === tab.id;
            return (
              <div
                key={tab.id}
                role="tab"
                aria-selected={isActive}
                tabIndex={isActive ? 0 : -1}
                className={`doc-tab${isActive ? ' active' : ''}`}
                title={t(lang, 'renameTabHint')}
                onClick={() => onSelect(tab.id)}
                onDoubleClick={() => setRenaming({ id: tab.id, value: tab.title })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelect(tab.id);
                  } else if (e.key === 'F2') {
                    e.preventDefault();
                    setRenaming({ id: tab.id, value: tab.title });
                  }
                }}
              >
                {tab.dirty && <span className="tab-dirty-dot" aria-hidden="true" />}
                {isRenaming ? (
                  <input
                    className="tab-rename-input"
                    value={renaming.value}
                    autoFocus
                    onClick={(e) => e.stopPropagation()}
                    onChange={(e) => setRenaming({ id: tab.id, value: e.target.value })}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') commitRename();
                      else if (e.key === 'Escape') setRenaming(null);
                    }}
                  />
                ) : (
                  <span className="doc-tab-title">{tab.title}</span>
                )}
                {tabs.length > 1 && (
                  <button
                    type="button"
                    className="tab-x"
                    title={t(lang, 'closeTab')}
                    aria-label={t(lang, 'closeTab')}
                    onClick={(e) => {
                      e.stopPropagation();
                      onClose(tab.id);
                    }}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {showArrows && (
          <button
            type="button"
            className="doc-tab-nav"
            disabled={!scrollState.right}
            title={t(lang, 'scrollTabsRight')}
            aria-label={t(lang, 'scrollTabsRight')}
            onClick={() => {
              scrollRef.current?.scrollBy({ left: 170, behavior: 'smooth' });
              window.setTimeout(updateScrollState, 220);
            }}
          >
            <ChevronRight size={14} />
          </button>
        )}

        <button
          type="button"
          className="doc-tab-add"
          title={t(lang, 'newSessionTab')}
          aria-label={t(lang, 'newSessionTab')}
          onClick={onAdd}
        >
          <Plus size={14} />
        </button>
      </div>

      <div className="bottom-status">
        <span className={`status-dot${dirty ? ' dirty' : ''}`} />
        <span>{dirty ? t(lang, 'sessionUnsaved') : t(lang, 'sessionSaved')}</span>
        <span className="status-sep">·</span>
        <span className="mono-sm">
          {atomCount} {t(lang, 'sessionAtoms')}
        </span>
        {onCollapse && (
          <button
            type="button"
            className="icon-xs"
            onClick={onCollapse}
            title={t(lang, 'collapsePanel')}
            aria-label={t(lang, 'collapsePanel')}
          >
            <ChevronDown size={14} />
          </button>
        )}
      </div>
    </footer>
  );
}
