import { useQuery } from '@tanstack/react-query';
import { FileText, Search } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { type KeyboardEvent, useDeferredValue, useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { trpc } from '../trpc.ts';

/** Ctrl+K / ⌘K ile her yerden açılan arama penceresi. */
export function CommandPalette({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onOpenChange(true);
      }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, [onOpenChange]);

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
        <Dialog.Content className="fixed top-[12vh] left-1/2 z-50 w-[min(36rem,calc(100vw-2rem))] -translate-x-1/2 overflow-hidden rounded-xl border border-primary bg-popover dark:shadow-[0_0_48px_-12px_var(--neon-cyan)]">
          <Dialog.Title className="sr-only">Axtarış</Dialog.Title>
          <Dialog.Description className="sr-only">Söz yazın, ox düymələri ilə seçib Enter basın.</Dialog.Description>
          <Results close={() => onOpenChange(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// Ayrı bileşen: pencere kapanınca yazılan da sıfırlanır.
function Results({ close }: { close: () => void }) {
  const [text, setText] = useState('');
  const [active, setActive] = useState(0);
  const [, navigate] = useLocation();
  const q = useDeferredValue(text.trim());
  const found = useQuery({ ...trpc.pages.search.queryOptions({ q }), enabled: q !== '' });
  const all = useQuery(trpc.pages.list.queryOptions());
  const items = ((q ? found.data : all.data)?.slice(0, 8) ?? []).map((p) => ({ key: String(p.id), href: `/p/${p.id}`, label: p.title }));
  if (q) items.push({ key: 'all', href: `/search?q=${encodeURIComponent(q)}`, label: 'Bütün nəticələr' });
  const selected = Math.min(active, items.length - 1);

  const go = (href: string) => {
    // Editörde kaydedilmemiş yazı varsa önce sorulur (bkz. PageForm).
    if (!dispatchEvent(new Event('wiki:leave', { cancelable: true }))) return;
    close();
    navigate(href);
  };
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((selected + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % (items.length || 1));
    } else if (e.key === 'Enter') {
      const item = items[selected];
      if (item) go(item.href);
    }
  };

  return (
    <>
      <div className="flex items-center gap-3 border-b px-4">
        <Search className="size-5 text-primary" aria-hidden="true" />
        <input
          value={text} onChange={(e) => { setText(e.target.value); setActive(0); }} onKeyDown={onKeyDown}
          role="combobox" aria-expanded="true" aria-controls="palette-list" aria-autocomplete="list"
          aria-activedescendant={items[selected] ? `palette-${items[selected].key}` : undefined}
          aria-label="Səhifələrdə axtar" placeholder="Nə axtarırsınız?" maxLength={100} autoFocus
          className="h-14 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
        />
      </div>
      <ul id="palette-list" role="listbox" aria-label="Nəticələr" className="max-h-[50vh] overflow-y-auto p-2">
        {items.map((item, i) => (
          <li
            key={item.key} id={`palette-${item.key}`} role="option" aria-selected={i === selected}
            onMouseMove={() => setActive(i)} onClick={() => go(item.href)}
            className="flex cursor-pointer items-center gap-3 rounded-lg border-l-2 border-transparent px-3 py-2.5 aria-selected:border-neon-pink aria-selected:bg-muted"
          >
            <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            {item.label}
          </li>
        ))}
      </ul>
      {q !== '' && found.data?.length === 0 && <p role="status" className="px-5 pb-4 text-sm text-muted-foreground">Heç nə tapılmadı.</p>}
    </>
  );
}
