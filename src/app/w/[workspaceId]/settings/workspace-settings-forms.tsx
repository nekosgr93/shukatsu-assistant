'use client';

import { useActionState } from 'react';
import { Button, Field, Input, Notice, Textarea } from '@/components/ui';
import { submittedValues, type ActionResult } from '@/lib/action-result';
import { ja } from '@/messages/ja';

export function WorkspaceInfoForm({
  workspace,
  action,
}: {
  workspace: { name: string; started_on: string; note: string; archived_at: string | null };
  action: (prev: ActionResult | null, formData: FormData) => Promise<ActionResult>;
}) {
  const [state, formAction, pending] = useActionState(action, null);
  const readOnly = Boolean(workspace.archived_at);
  // 失敗時顯示剛才送出的值；成功時顯示伺服器重新讀取的儲存值。
  const values = submittedValues(state);

  return (
    <form action={formAction} className="space-y-4">
      <fieldset disabled={readOnly || pending} className="space-y-4">
        <Field label={ja.workspace.name}>
          <Input name="name" defaultValue={values?.name ?? workspace.name} maxLength={100} required />
        </Field>
        <Field label={ja.workspace.startedOn}>
          <Input
            name="startedOn"
            type="date"
            defaultValue={values?.startedOn ?? workspace.started_on}
            required
          />
        </Field>
        <Field label={ja.workspace.note}>
          <Textarea name="note" defaultValue={values?.note ?? workspace.note} maxLength={2000} />
        </Field>
      </fieldset>
      {state && <Notice tone={state.ok ? 'success' : 'error'}>{state.ok ? state.message : state.error}</Notice>}
      {!readOnly && (
        <Button type="submit" disabled={pending}>
          {pending ? ja.common.saving : ja.common.save}
        </Button>
      )}
    </form>
  );
}

export function ArchiveToggle({
  archived,
  archive,
  unarchive,
}: {
  archived: boolean;
  archive: () => Promise<ActionResult>;
  unarchive: () => Promise<ActionResult>;
}) {
  const [state, formAction, pending] = useActionState(archived ? unarchive : archive, null);

  return (
    <form action={formAction} className="space-y-3">
      <p className="text-sm text-stone-600">{ja.workspace.archiveDescription}</p>
      {state && !state.ok && <Notice tone="error">{state.error}</Notice>}
      <Button type="submit" variant="secondary" disabled={pending}>
        {archived ? ja.workspace.unarchive : ja.workspace.archive}
      </Button>
    </form>
  );
}
