import { Popover } from 'radix-ui';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { EMOJIS, ICON_KEYS } from '../../shared/icons.ts';
import { CategoryIcon, LUCIDE } from './CategoryIcon.tsx';

const CELL = 'flex size-9 items-center justify-center rounded-md border text-lg hover:bg-muted aria-pressed:border-primary aria-pressed:bg-muted aria-pressed:text-primary';

/** Simge seçici; formda `icon` adıyla gider ("" = otomatik). Izgara yalnız açılınca çizilir. */
export function IconPicker({ defaultValue, id, label }: { defaultValue: string | null; id: number; label: string }) {
  const [value, setValue] = useState(defaultValue ?? '');
  const [open, setOpen] = useState(false);
  const pick = (next: string) => { setValue(next); setOpen(false); };
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <input type="hidden" name="icon" value={value} />
      <Popover.Trigger asChild>
        <Button type="button" variant="outline" size="icon" aria-label={`${label}: ${value || 'avtomatik'}`}>
          <CategoryIcon icon={value || null} id={id} className="size-4" />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content align="start" className="z-50 max-h-80 w-[min(22rem,90vw)] space-y-3 overflow-y-auto rounded-xl border bg-popover p-3 shadow-lg">
          <Button type="button" size="sm" variant={value ? 'outline' : 'default'} aria-pressed={!value} onClick={() => pick('')}>Avtomatik</Button>
          <div role="group" aria-label="İkonlar" className="flex flex-wrap gap-1">
            {ICON_KEYS.map((key) => {
              const Icon = LUCIDE[key];
              return (
                <button key={key} type="button" className={CELL} aria-label={key} aria-pressed={value === key} onClick={() => pick(key)}>
                  <Icon aria-hidden="true" className="size-4" />
                </button>
              );
            })}
          </div>
          <div role="group" aria-label="Emoji" className="flex flex-wrap gap-1">
            {EMOJIS.map((emoji) => (
              <button key={emoji} type="button" className={CELL} aria-label={emoji} aria-pressed={value === emoji} onClick={() => pick(emoji)}>{emoji}</button>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
