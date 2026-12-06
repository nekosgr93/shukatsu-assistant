'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Badge } from '@/components/badge';

/** 點擊後變成輸入框的文字儲存格。Enter（多行時為 Ctrl/⌘+Enter）或失焦存檔，Esc 取消。 */
export function EditableText({
  value,
  onCommit,
  readOnly,
  multiline,
  maxLength,
  type = 'text',
  display,
  label,
}: {
  value: string;
  onCommit: (next: string) => void;
  readOnly?: boolean;
  multiline?: boolean;
  maxLength?: number;
  type?: 'text' | 'url' | 'date';
  /** 顯示用（例如連結）；沒有就顯示 value */
  display?: ReactNode;
  label: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const cancelled = useRef(false);

  if (readOnly || !editing) {
    return (
      <div
        role={readOnly ? undefined : 'button'}
        tabIndex={readOnly ? undefined : 0}
        aria-label={readOnly ? undefined : label}
        className={`min-h-6 whitespace-pre-wrap break-words ${readOnly ? '' : 'cursor-text'}`}
        onClick={(e) => {
          if (readOnly || (e.target as HTMLElement).closest('a')) return;
          setDraft(value);
          setEditing(true);
        }}
        onKeyDown={(e) => {
          if (!readOnly && e.key === 'Enter') {
            setDraft(value);
            setEditing(true);
          }
        }}
      >
        {display ?? value}
      </div>
    );
  }

  const finish = () => {
    setEditing(false);
    if (cancelled.current) {
      cancelled.current = false;
      return;
    }
    if (draft !== value) onCommit(draft);
  };

  const common = {
    autoFocus: true,
    'aria-label': label,
    value: draft,
    maxLength,
    onBlur: finish,
    className:
      'block w-full rounded border border-stone-400 bg-white px-1.5 py-0.5 text-sm focus:outline-none focus:ring-2 focus:ring-stone-300',
  };

  return multiline ? (
    <textarea
      {...common}
      rows={3}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          cancelled.current = true;
          e.currentTarget.blur();
        } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.currentTarget.blur();
        }
      }}
    />
  ) : (
    <input
      {...common}
      type={type}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          cancelled.current = true;
          e.currentTarget.blur();
        } else if (e.key === 'Enter') {
          e.currentTarget.blur();
        }
      }}
    />
  );
}

export type BadgeChoice = { value: string; label: string; color: string };

/**
 * 彩色標籤的單選儲存格（順位、進捗）。點擊展開選單。
 * 選單用 portal 放到 body、以 fixed 定位：儲存格有 overflow-hidden，放在裡面會被裁掉。
 */
export function BadgeSelect({
  value,
  choices,
  onChange,
  readOnly,
  label,
}: {
  value: string;
  choices: BadgeChoice[];
  onChange: (next: string) => void;
  readOnly?: boolean;
  label: string;
}) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; maxHeight: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const current = choices.find((c) => c.value === value);

  // 依按鈕位置決定選單位置；下方空間不夠時往上開
  useLayoutEffect(() => {
    if (!open || !ref.current) return;
    const r = ref.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 8;
    const above = r.top - 8;
    const left = Math.min(r.left, window.innerWidth - 216);
    setPos(
      below >= 200 || below >= above
        ? { left, top: r.bottom + 4, maxHeight: Math.min(288, below) }
        : { left, bottom: window.innerHeight - r.top + 4, maxHeight: Math.min(288, above) },
    );
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onPointerDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!ref.current?.contains(t) && !listRef.current?.contains(t)) close();
    };
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && close();
    // fixed 定位不會跟著捲動，捲動（選單本身以外）或縮放視窗就關閉
    const onScroll = (e: Event) => {
      if (!listRef.current?.contains(e.target as Node)) close();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  const badge = current ? <Badge color={current.color}>{current.label}</Badge> : null;
  if (readOnly) return badge;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        className="max-w-full rounded focus-visible:outline-2 focus-visible:outline-stone-500"
        onClick={() => setOpen((o) => !o)}
      >
        {badge ?? <span className="text-stone-400">—</span>}
      </button>
      {open &&
        pos &&
        createPortal(
        <ul
          ref={listRef}
          role="listbox"
          aria-label={label}
          style={{ position: 'fixed', left: pos.left, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight }}
          className="z-[60] w-52 overflow-auto rounded-md border border-stone-200 bg-white py-1 shadow-lg"
        >
          {choices.map((c) => (
            <li key={c.value}>
              <button
                type="button"
                role="option"
                aria-selected={c.value === value}
                className="flex w-full items-center px-3 py-1.5 text-left hover:bg-stone-100 aria-selected:bg-stone-50"
                onClick={() => {
                  setOpen(false);
                  if (c.value !== value) onChange(c.value);
                }}
              >
                <Badge color={c.color}>{c.label}</Badge>
              </button>
            </li>
          ))}
        </ul>,
          document.body,
        )}
    </div>
  );
}

/** http/https 的 URL 才渲染成連結（javascript: 等一律當成文字）。 */
export function isSafeUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}
