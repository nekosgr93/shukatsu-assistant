'use client';

import { useActionState, useState } from 'react';
import type { ActionResult } from '@/lib/action-result';
import { Button, Input, Notice } from './ui';

/** 輸入值與 expected 完全相同（不 trim、區分全形半形）才能按下刪除。 */
export function ConfirmDeleteForm({
  expected,
  label,
  buttonLabel,
  action,
}: {
  expected: string;
  label: string;
  buttonLabel: string;
  action: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const [value, setValue] = useState('');

  return (
    <form action={formAction} className="space-y-3">
      <label className="block space-y-1">
        <span className="text-sm text-stone-700">{label}</span>
        <Input
          name="confirmation"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          autoComplete="off"
        />
      </label>
      {state && !state.ok && <Notice tone="error">{state.error}</Notice>}
      <Button type="submit" variant="danger" disabled={pending || value !== expected}>
        {buttonLabel}
      </Button>
    </form>
  );
}
