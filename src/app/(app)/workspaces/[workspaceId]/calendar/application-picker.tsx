'use client';

import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import type { ApplicationChoice } from '@/lib/events/types';
import { ja } from '@/messages/ja';

const f = ja.events.form;

const labelOf = (a: ApplicationChoice) => (a.jobTitle ? `${a.company}（${a.jobTitle}）` : a.company);

/**
 * 行程表單的應募選擇器：按鈕打開後，上面有搜尋框、下面是清單（公司名、職種都能搜）。
 * 「なし」固定在最上面，用來取消連結。
 * 不包在 Field 的 <label> 裡：label 裡點清單會連帶觸發按鈕。
 */
export function ApplicationPicker({
  applications,
  value,
  onChange,
}: {
  applications: ApplicationChoice[];
  value: string | null;
  onChange: (id: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const labelId = `${id}-label`;
  const buttonId = `${id}-button`;
  const listId = `${id}-list`;
  const optionId = (i: number) => `${id}-option-${i}`;

  const q = query.trim().toLowerCase();
  const matches = q
    ? applications.filter((a) => a.company.toLowerCase().includes(q) || a.jobTitle.toLowerCase().includes(q))
    : applications;
  // 第 0 個是「なし」。
  const items: { id: string | null; label: string }[] = [
    { id: null, label: f.noApplication },
    ...matches.map((a) => ({ id: a.id, label: labelOf(a) })),
  ];
  const selected = applications.find((a) => a.id === value);

  // 點選擇器以外的地方就關掉。
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  // 目前項目超出清單可視範圍時捲過去。
  useEffect(() => {
    if (open) document.getElementById(optionId(active))?.scrollIntoView?.({ block: 'nearest' });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, active]);

  const openList = () => {
    setQuery('');
    const i = items.findIndex((it) => it.id === value);
    setActive(i < 0 ? 0 : i);
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    buttonRef.current?.focus();
  };

  const choose = (i: number) => {
    onChange(items[i].id);
    close();
  };

  const onSearch = (text: string) => {
    setQuery(text);
    // 有輸入時，預設選第一個符合的應募，按 Enter 就能選。
    setActive(text.trim() ? 1 : 0);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      // 不要送出表單。
      e.preventDefault();
      choose(Math.min(active, items.length - 1));
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const activeIndex = Math.min(active, items.length - 1);
  return (
    <div ref={rootRef} className="relative space-y-1">
      <span id={labelId} className="block text-sm font-medium text-stone-700">
        {f.application}
      </span>
      <button
        ref={buttonRef}
        id={buttonId}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-labelledby={`${labelId} ${buttonId}`}
        className="flex w-full items-center rounded-md border border-stone-300 bg-white px-3 py-2 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-stone-900"
        onClick={() => (open ? setOpen(false) : openList())}
      >
        <span className={selected ? 'truncate' : 'truncate text-stone-500'}>{selected ? labelOf(selected) : f.noApplication}</span>
        <span aria-hidden className="ml-auto pl-2 text-stone-400">
          ▾
        </span>
      </button>
      {open && (
        <div className="absolute inset-x-0 top-full z-10 mt-1 rounded-md border border-stone-200 bg-white shadow-lg">
          <div className="border-b border-stone-200 p-2">
            <input
              type="search"
              role="combobox"
              aria-label={f.applicationSearch}
              aria-expanded
              aria-controls={listId}
              aria-autocomplete="list"
              aria-activedescendant={optionId(activeIndex)}
              placeholder={f.applicationSearch}
              autoFocus
              className="w-full rounded border border-stone-300 px-2 py-1 text-sm focus:outline-2 focus:outline-stone-900"
              value={query}
              onChange={(e) => onSearch(e.target.value)}
              onKeyDown={onKeyDown}
            />
          </div>
          <ul id={listId} role="listbox" aria-labelledby={labelId} className="max-h-60 overflow-y-auto py-1">
            {items.map((it, i) => (
              <li
                key={it.id ?? ''}
                id={optionId(i)}
                role="option"
                aria-selected={it.id === value}
                className={`cursor-pointer px-3 py-1.5 text-sm ${i === activeIndex ? 'bg-stone-100' : ''} ${
                  it.id === value ? 'font-semibold' : ''
                } ${it.id === null ? 'text-stone-500' : ''}`}
                // 按下時不讓搜尋框失去焦點。
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => choose(i)}
              >
                {it.label}
              </li>
            ))}
          </ul>
          {matches.length === 0 && q && <p className="px-3 pb-2 text-sm text-stone-500">{f.applicationNoMatch}</p>}
        </div>
      )}
    </div>
  );
}
