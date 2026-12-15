import { useMutation, useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { Confirm, ErrorText, Field, onSubmit } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { IconPicker } from '../components/IconPicker.tsx';
import { trpc } from '../trpc.ts';
import { type Category, categoryTree } from './wiki.tsx';

export function Categories() {
  const categories = useQuery(trpc.categories.list.queryOptions());
  const create = useMutation(trpc.categories.create.mutationOptions());
  const update = useMutation(trpc.categories.update.mutationOptions());
  const remove = useMutation(trpc.categories.delete.mutationOptions());
  const parentField = useId();
  const tree = categoryTree(categories.data ?? []);

  const row = (category: Category) => (
    <form className="flex gap-2" onSubmit={onSubmit((v) => update.mutate({ id: category.id, name: v.name!, icon: v.icon || null }))}>
      <IconPicker key={category.icon ?? ''} id={category.id} defaultValue={category.icon} label={`${category.name} simgəsi`} />
      <Input key={category.name} name="name" defaultValue={category.name} aria-label={`${category.name} kateqoriyasının adı`} required />
      <Button type="submit" variant="outline">Yadda saxla</Button>
      <Confirm
        trigger={<Button type="button" variant="outline">Sil</Button>}
        title="Kateqoriya silinsin?"
        description={`"${category.name}" silinəcək. Yalnız boş kateqoriya silinə bilər.`}
        action="Sil"
        onConfirm={() => remove.mutate({ id: category.id })}
      />
    </form>
  );

  return (
    <div className="max-w-xl space-y-6">
      <h1>Kateqoriyalar</h1>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          const form = e.currentTarget;
          onSubmit((v) =>
            create.mutate({ name: v.name!, parentId: v.parentId ? Number(v.parentId) : null, icon: v.icon || null }, { onSuccess: () => form.reset() }),
          )(e);
        }}
      >
        <Field label="Yeni kateqoriya" name="name" required minLength={2} maxLength={60} />
        <div className="flex items-center gap-2">
          <span className="text-sm font-medium">Simge</span>
          <IconPicker key={create.submittedAt} id={0} defaultValue={null} label="Yeni kateqoriya simgəsi" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor={parentField}>Üst kateqoriya</Label>
          <NativeSelect id={parentField} name="parentId">
            <NativeSelectOption value="">Yoxdur (birinci səviyyə)</NativeSelectOption>
            {tree.map((top) => <NativeSelectOption key={top.id} value={top.id}>{top.name}</NativeSelectOption>)}
          </NativeSelect>
        </div>
        <Button type="submit" disabled={create.isPending}>Əlavə et</Button>
      </form>
      <ErrorText error={create.error ?? update.error ?? remove.error} />
      <ul className="panel space-y-3 empty:hidden">
        {tree.map((top) => (
          <li key={top.id} className="space-y-2">
            {row(top)}
            {top.children.length > 0 && (
              <ul className="space-y-2 pl-6">
                {top.children.map((child) => <li key={child.id}>{row(child)}</li>)}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
