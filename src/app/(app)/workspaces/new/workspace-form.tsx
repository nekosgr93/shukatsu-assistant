'use client';

import { useActionState } from 'react';
import { Button, Field, Input, Notice, Textarea } from '@/components/ui';
import { submittedValues } from '@/lib/action-result';
import { createWorkspace } from '@/lib/workspaces/actions';
import { ja } from '@/messages/ja';

export function NewWorkspaceForm({ defaultStartedOn }: { defaultStartedOn: string }) {
  const [state, formAction, pending] = useActionState(createWorkspace, null);
  const values = submittedValues(state);

  return (
    <form action={formAction} className="space-y-4">
      <Field label={ja.workspace.name}>
        <Input
          name="name"
          defaultValue={values?.name}
          maxLength={100}
          placeholder={ja.workspace.namePlaceholder}
          required
          autoFocus
        />
      </Field>
      <Field label={ja.workspace.startedOn}>
        <Input name="startedOn" type="date" defaultValue={values?.startedOn ?? defaultStartedOn} required />
      </Field>
      <Field label={ja.workspace.note}>
        <Textarea name="note" defaultValue={values?.note} maxLength={2000} />
      </Field>
      {state && !state.ok && <Notice tone="error">{state.error}</Notice>}
      <Button type="submit" disabled={pending}>
        {pending ? ja.workspace.creating : ja.workspace.create}
      </Button>
    </form>
  );
}
