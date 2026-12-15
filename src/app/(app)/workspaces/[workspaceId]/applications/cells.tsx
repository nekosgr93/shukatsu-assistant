'use client';

import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Badge } from '@/components/badge';
import { TEXT_LIMITS } from '@/lib/applications/constants';
import { ja } from '@/messages/ja';
import { NO_SOURCE } from '@/lib/applications/constants';
import type { SourceOption } from '@/lib/applications/types';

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

type PopupPos = { left: number; top?: number; bottom?: number; maxHeight: number };

/**
 * 貼在某個元素旁的浮動面板。面板用 portal 放到 body、以 fixed 定位：
 * 儲存格有 overflow-hidden，放在裡面會被裁掉。
 * 點外面、Esc、捲動（面板本身以外）、縮放視窗都會關閉。
 */
function useAnchoredPopup<P extends HTMLElement>(open: boolean, close: () => void, width: number) {
  const anchorRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<P>(null);
  const [pos, setPos] = useState<PopupPos | null>(null);
  const closeRef = useRef(close);
  useLayoutEffect(() => {
    closeRef.current = close;
  });

  // 依錨點位置決定面板位置；下方空間不夠時往上開
  useLayoutEffect(() => {
    if (!open || !anchorRef.current) return;
    const r = anchorRef.current.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 8;
    const above = r.top - 8;
    const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
    setPos(
      below >= 200 || below >= above
        ? { left, top: r.bottom + 4, maxHeight: Math.min(288, below) }
        : { left, bottom: window.innerHeight - r.top + 4, maxHeight: Math.min(288, above) },
    );
  }, [open, width]);

  useEffect(() => {
    if (!open) return;
    const close = () => closeRef.current();
    const inside = (t: EventTarget | null) =>
      Boolean(anchorRef.current?.contains(t as Node) || panelRef.current?.contains(t as Node));
    const onPointerDown = (e: PointerEvent) => !inside(e.target) && close();
    const onKeyDown = (e: KeyboardEvent) => e.key === 'Escape' && close();
    const onScroll = (e: Event) => !panelRef.current?.contains(e.target as Node) && close();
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

  const style = pos
    ? ({ position: 'fixed', left: pos.left, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxHeight, width } as const)
    : undefined;
  return { anchorRef, panelRef, style: open ? style : undefined };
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
  const { anchorRef, panelRef, style } = useAnchoredPopup<HTMLUListElement>(open, () => setOpen(false), 208);
  const current = choices.find((c) => c.value === value);

  const badge = current ? <Badge color={current.color}>{current.label}</Badge> : null;
  if (readOnly) return badge;

  return (
    <div ref={anchorRef} className="relative">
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
      {style &&
        createPortal(
          <ul
            ref={panelRef}
            role="listbox"
            aria-label={label}
            style={style}
            className="z-[60] overflow-auto rounded-md border border-stone-200 bg-white py-1 shadow-lg"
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

/** 來源（応募経路）的單選：最後一個選項是「未設定」，選它時回傳 null。 */
export function SourceSelect({
  value,
  options,
  onChange,
  readOnly,
  label,
}: {
  value: string | null;
  options: SourceOption[];
  onChange: (next: string | null) => void;
  readOnly?: boolean;
  label: string;
}) {
  const choices: BadgeChoice[] = [
    ...options.map((o) => ({ value: o.id, label: o.label, color: o.color })),
    { value: NO_SOURCE, label: ja.sourceOptions.unset, color: 'gray' },
  ];
  return (
    <BadgeSelect
      label={label}
      value={value ?? NO_SOURCE}
      choices={choices}
      readOnly={readOnly}
      onChange={(v) => onChange(v === NO_SOURCE ? null : v)}
    />
  );
}

/**
 * 職種＋求人 URL 的儲存格：有 URL 時文字是連結（↗），點 ✎ 或空白處開小視窗同時編輯兩者。
 * 只有 URL 沒有職種時直接顯示網址。
 */
export function LinkCell({
  title,
  url,
  readOnly,
  onSave,
}: {
  title: string;
  url: string;
  readOnly?: boolean;
  onSave: (patch: { jobTitle?: string; jobUrl?: string }) => void;
}) {
  const t = ja.applications.link;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState({ title, url });
  const [invalid, setInvalid] = useState(false);
  const { anchorRef, panelRef, style } = useAnchoredPopup<HTMLFormElement>(open, () => setOpen(false), 320);
  const safe = isSafeUrl(url);
  const text = title || (safe ? url : '');

  const startEdit = () => {
    if (readOnly) return;
    setDraft({ title, url });
    setInvalid(false);
    setOpen(true);
  };

  return (
    <div
      ref={anchorRef}
      className={`group flex min-h-6 items-start gap-1 ${readOnly ? '' : 'cursor-text'}`}
      onClick={(e) => {
        // React 的事件會穿過 portal 冒泡上來：小視窗裡的點擊不在這個 div 的 DOM 內，要忽略，
        // 否則點輸入框會重新開始編輯、把草稿重設回原值。
        if (!e.currentTarget.contains(e.target as Node)) return;
        if ((e.target as HTMLElement).closest('a, button')) return;
        startEdit();
      }}
    >
      <div className="min-w-0 flex-1 break-words whitespace-pre-wrap">
        {safe && text ? (
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className={`underline decoration-stone-400 underline-offset-2 hover:decoration-stone-800 ${title ? '' : 'break-all'}`}
          >
            {text}
            <span aria-hidden className="ml-0.5 text-xs text-stone-400">
              ↗
            </span>
          </a>
        ) : (
          title
        )}
      </div>
      {!readOnly && (
        <button
          type="button"
          aria-label={t.edit}
          aria-expanded={open}
          className="shrink-0 rounded px-1 text-xs text-stone-400 opacity-0 group-hover:opacity-100 hover:text-stone-800 focus-visible:opacity-100 aria-expanded:opacity-100"
          onClick={startEdit}
        >
          ✎
        </button>
      )}
      {style &&
        createPortal(
          <form
            ref={panelRef}
            style={style}
            className="z-[60] space-y-2 rounded-md border border-stone-200 bg-white p-3 text-sm shadow-lg"
            onSubmit={(e) => {
              e.preventDefault();
              const next = { title: draft.title.trim(), url: draft.url.trim() };
              if (next.url && !isSafeUrl(next.url)) {
                setInvalid(true);
                return;
              }
              const patch: { jobTitle?: string; jobUrl?: string } = {};
              if (next.title !== title) patch.jobTitle = next.title;
              if (next.url !== url) patch.jobUrl = next.url;
              setOpen(false);
              if (Object.keys(patch).length) onSave(patch);
            }}
          >
            <label className="block">
              <span className="mb-0.5 block text-xs text-stone-500">{t.title}</span>
              <input
                autoFocus
                value={draft.title}
                maxLength={TEXT_LIMITS.jobTitle}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                className="block w-full rounded border border-stone-300 px-2 py-1 focus:outline-none focus:ring-2 focus:ring-stone-300"
              />
            </label>
            <label className="block">
              <span className="mb-0.5 block text-xs text-stone-500">{t.url}</span>
              <input
                type="url"
                value={draft.url}
                maxLength={TEXT_LIMITS.jobUrl}
                placeholder="https://"
                aria-invalid={invalid}
                onChange={(e) => {
                  setDraft({ ...draft, url: e.target.value });
                  setInvalid(false);
                }}
                className="block w-full rounded border border-stone-300 px-2 py-1 focus:outline-none focus:ring-2 focus:ring-stone-300 aria-invalid:border-red-500"
              />
            </label>
            {invalid && <p className="text-xs text-red-700">{ja.applications.invalidUrl}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="rounded px-2 py-1 text-stone-600 hover:bg-stone-100" onClick={() => setOpen(false)}>
                {ja.common.cancel}
              </button>
              <button type="submit" className="rounded bg-stone-900 px-3 py-1 text-white hover:bg-stone-700">
                {ja.common.save}
              </button>
            </div>
          </form>,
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
