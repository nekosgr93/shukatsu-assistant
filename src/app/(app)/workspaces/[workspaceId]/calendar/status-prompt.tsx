'use client';

import { useState } from 'react';
import { Button, Notice } from '@/components/ui';
import { changeStatus } from '@/lib/applications/actions';
import type { StatusOption } from '@/lib/applications/types';
import { safeCall } from '@/lib/safe-call';
import { ja } from '@/messages/ja';

const t = ja.events;

/** 進捗連動：建議的進捗要不要改。確定才呼叫 changeStatus，取消什麼都不做。 */
export function StatusPrompt({
  workspaceId,
  suggestion,
  onDone,
}: {
  workspaceId: string;
  suggestion: { applicationId: string; option: StatusOption };
  onDone: (changed: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const message = t.statusPrompt(suggestion.option.label);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    const res = await safeCall(() => changeStatus(workspaceId, [suggestion.applicationId], suggestion.option.id));
    setBusy(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    onDone(true);
  };

  return (
    <>
      <div className="fixed inset-0 z-40 bg-stone-900/30" aria-hidden />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-label={message}
        className="fixed top-1/2 left-1/2 z-50 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 -translate-y-1/2 space-y-4 rounded-lg border border-stone-200 bg-white p-5 shadow-xl"
      >
        <p className="text-sm">{message}</p>
        {error && <Notice tone="error">{error}</Notice>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" disabled={busy} onClick={() => onDone(false)}>
            {t.statusKeep}
          </Button>
          <Button type="button" disabled={busy} onClick={confirm}>
            {t.statusChange}
          </Button>
        </div>
      </div>
    </>
  );
}
