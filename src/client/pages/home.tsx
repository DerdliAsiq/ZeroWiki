import { useQuery } from '@tanstack/react-query';
import { Bug, Globe, Lock, Network, Search, Shield, Terminal } from 'lucide-react';
import type { CSSProperties } from 'react';
import { Link } from 'wouter';
import { ErrorText } from '@/components/common';
import { Button } from '@/components/ui/button';
import { type Output, trpc, type User } from '../trpc.ts';
import { canEdit, categoryTree, formatDate } from './wiki.tsx';

const ICONS = [Network, Globe, Lock, Terminal, Shield, Bug];
const COLORS = ['--neon-cyan', '--neon-pink', '--neon-violet', '--neon-green'];
const SHOWN = 5;

type PageItem = Output['pages']['list'][number];

const neon = (i: number) => ({ '--neon': `var(${COLORS[i % COLORS.length]})` }) as CSSProperties;

function PageLinks({ pages }: { pages: PageItem[] }) {
  const link = (p: PageItem) => (
    <li key={p.id}><Link href={`/p/${p.id}`} className="block py-0.5 hover:text-primary hover:underline">{p.title}</Link></li>
  );
  return (
    <>
      <ul>{pages.slice(0, SHOWN).map(link)}</ul>
      {pages.length > SHOWN && (
        <details>
          <summary className="cursor-pointer text-sm text-muted-foreground hover:text-primary">Daha {pages.length - SHOWN} səhifə</summary>
          <ul>{pages.slice(SHOWN).map(link)}</ul>
        </details>
      )}
    </>
  );
}

export function Home({ user, onSearch }: { user: User; onSearch: () => void }) {
  const pages = useQuery(trpc.pages.list.queryOptions());
  const categories = useQuery(trpc.categories.list.queryOptions());
  const recent = useQuery(trpc.pages.recent.queryOptions());
  if (!pages.data || !categories.data) return <ErrorText error={pages.error ?? categories.error} />;

  const inCategory = (id: number | null) => pages.data.filter((p) => p.categoryId === id);
  const cards = categoryTree(categories.data).map((top) => ({
    id: top.id,
    name: top.name,
    direct: inCategory(top.id),
    groups: top.children.map((child) => ({ id: child.id, name: child.name, pages: inCategory(child.id) })),
  }));
  const loose = inCategory(null);
  if (loose.length > 0) cards.push({ id: 0, name: 'Kateqoriyasız', direct: loose, groups: [] });

  return (
    <div className="space-y-8">
      <section className="grid-lines rounded-2xl border px-4 py-10 text-center sm:py-16">
        <h1 className="neon-title text-4xl sm:text-5xl">Klubun bilik bazası</h1>
        <p className="mt-3 text-muted-foreground">Kibertəhlükəsizlik üzrə qeydlər, bir yerdə.</p>
        <button
          type="button" onClick={onSearch}
          className="mx-auto mt-6 flex w-full max-w-lg cursor-pointer items-center gap-3 rounded-xl border border-primary bg-card px-4 py-3 text-left text-muted-foreground transition-shadow dark:shadow-[0_0_22px_-8px_var(--neon-cyan)] dark:hover:shadow-[0_0_32px_-6px_var(--neon-cyan)]"
        >
          <Search className="size-5 text-primary" aria-hidden="true" />
          <span className="flex-1">Nə axtarırsınız?</span>
          <kbd className="hidden rounded border px-1.5 py-0.5 font-mono text-xs sm:block">Ctrl K</kbd>
        </button>
        <Button asChild className="mt-4"><Link href="/new">{canEdit(user) ? 'Yeni səhifə' : 'Yeni səhifə təklif et'}</Link></Button>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="home-categories" className="space-y-4">
          <h2 id="home-categories">Səhifələr</h2>
          {cards.length === 0 && <p className="text-muted-foreground">Hələ səhifə yoxdur.</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            {cards.map((card, i) => {
              const Icon = ICONS[i % ICONS.length]!;
              const total = card.direct.length + card.groups.reduce((n, g) => n + g.pages.length, 0);
              return (
                <div key={card.id} className="neon-card space-y-3" style={neon(i)}>
                  <div className="flex items-center gap-3">
                    <Icon className="size-6 shrink-0 text-(--neon)" aria-hidden="true" />
                    <h3 className="flex-1 text-lg font-semibold">{card.name}</h3>
                    <span className="font-mono text-xs text-muted-foreground">{total} səhifə</span>
                  </div>
                  <PageLinks pages={card.direct} />
                  {card.groups.filter((g) => g.pages.length > 0).map((group) => (
                    <div key={group.id}>
                      <p className="text-sm font-medium text-muted-foreground">{group.name}</p>
                      <PageLinks pages={group.pages} />
                    </div>
                  ))}
                </div>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="home-recent" className="panel space-y-3">
          <h2 id="home-recent">Son dəyişikliklər</h2>
          <ErrorText error={recent.error} />
          <ul>
            {recent.data?.slice(0, 6).map((c) => (
              <li key={`${c.pageId}-${c.version}`} className="glow-row py-2">
                <Link href={`/p/${c.pageId}`} className="font-medium hover:text-primary">{c.title}</Link>
                <p className="text-sm text-muted-foreground">{c.authorName}, {formatDate(c.createdAt)}</p>
              </li>
            ))}
          </ul>
          <Link href="/recent" className="text-sm text-primary underline">Hamısına bax</Link>
        </section>
      </div>
    </div>
  );
}
