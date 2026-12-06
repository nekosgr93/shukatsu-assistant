'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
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

/** 彩色標籤的單選儲存格（順位、進捗）。點擊展開選單。 */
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
  const ref = useRef<HTMLDivElement>(null);
  const current = choices.find((c) => c.value === value);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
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
      {open && (
        <ul
          role="listbox"
          aria-label={label}
          className="absolute left-0 z-30 mt-1 max-h-72 w-52 overflow-auto rounded-md border border-stone-200 bg-white py-1 shadow-lg"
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
        </ul>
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
