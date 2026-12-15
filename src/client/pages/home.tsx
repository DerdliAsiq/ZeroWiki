import { useQuery } from '@tanstack/react-query';
import { Bug, Globe, Lock, Network, Shield, Terminal } from 'lucide-react';
import type { CSSProperties } from 'react';
import { Link } from 'wouter';
import { ErrorText } from '@/components/common';
import { Button } from '@/components/ui/button';
import { type Output, trpc, type User } from '../trpc.ts';
import { canEdit, categoryTree, formatDate } from './wiki.tsx';

const ICONS = [Globe, Network, Terminal, Lock, Shield, Bug];
const COLORS = ['--neon-red', '--neon-blue', '--neon-green', '--neon-violet'];
const SHOWN = 4;

type PageItem = Output['pages']['list'][number];

const neon = (i: number) => ({ '--neon': `var(${COLORS[i % COLORS.length]})` }) as CSSProperties;

function PageLinks({ pages }: { pages: PageItem[] }) {
  const link = (p: PageItem) => (
    <li key={p.id}>
      <Link href={`/p/${p.id}`} className="block py-0.5 text-sm text-muted-foreground transition-colors hover:text-foreground hover:underline">{p.title}</Link>
    </li>
  );
  return (
    <>
      <ul>{pages.slice(0, SHOWN).map(link)}</ul>
      {pages.length > SHOWN && (
        <details>
          <summary className="cursor-pointer text-sm hover:text-primary">Daha {pages.length - SHOWN} səhifə</summary>
          <ul>{pages.slice(SHOWN).map(link)}</ul>
        </details>
      )}
    </>
  );
}

/** Son değişiklikler, terminal penceresi görünümünde. */
function RecentTerminal() {
  const recent = useQuery(trpc.pages.recent.queryOptions());
  return (
    <section aria-label="Son dəyişikliklər" className="order-last rounded-2xl border bg-card/90 font-mono text-sm sm:order-none sm:col-span-2 lg:row-span-2 dark:bg-[#070a12]/90">
      <div aria-hidden="true" className="flex items-center gap-1.5 border-b px-4 py-2.5">
        <span className="size-2.5 rounded-full bg-neon-red" />
        <span className="size-2.5 rounded-full bg-neon-blue" />
        <span className="size-2.5 rounded-full bg-neon-green" />
        <span className="ml-2 text-xs text-muted-foreground">klub@zerowiki</span>
      </div>
      <div className="space-y-2 p-4">
        <p aria-hidden="true"><span className="text-neon-green">$</span> ls ./son-dəyişikliklər</p>
        <ErrorText error={recent.error} />
        <ul>
          {recent.data?.slice(0, 6).map((c, i) => (
            <li key={`${c.pageId}-${c.version}`} className={`glow-row py-1.5 ${i > 3 ? 'hidden sm:list-item' : ''}`}>
              <Link href={`/p/${c.pageId}`} className="hover:text-primary">{c.title}</Link>
              <span className="block text-xs text-muted-foreground">{c.authorName}, {formatDate(c.createdAt)}</span>
            </li>
          ))}
        </ul>
        <p>
          <span aria-hidden="true" className="text-neon-green">$</span>{' '}
          <Link href="/recent" className="text-primary hover:underline">hamısına bax</Link> <span aria-hidden="true" className="cursor" />
        </p>
      </div>
    </section>
  );
}

export function Home({ user, onSearch }: { user: User | null; onSearch: () => void }) {
  const pages = useQuery(trpc.pages.list.queryOptions());
  const categories = useQuery(trpc.categories.list.queryOptions());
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
    <div className="space-y-6 sm:space-y-10">
      <section className="px-2 pt-4 pb-2 text-center sm:pt-16">
        <p className="inline-flex items-center gap-2 rounded-full border border-neon-green/40 px-3 py-1 font-mono text-xs text-neon-green">
          <span aria-hidden="true" className="size-1.5 rounded-full bg-neon-green" />
          klubun açıq bilik bazası
        </p>
        <h1 className="mt-5 text-5xl leading-[1.15] font-extrabold sm:text-7xl">
          Öyrən. Qoru. <span className="gradient-text">Paylaş.</span>
        </h1>
        <p className="mt-4 text-lg text-muted-foreground">Kibertəhlükəsizlik klubunun bilik bazası. Oxumaq üçün hesab lazım deyil.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Button size="lg" onClick={onSearch}>Axtarışa başla</Button>
          <Button asChild size="lg" variant="outline">
            {user ? <Link href="/new">{canEdit(user) ? 'Yeni səhifə' : 'Yeni səhifə təklif et'}</Link> : <Link href="/register">Klubda iştirak et</Link>}
          </Button>
        </div>
      </section>

      <div className="grid items-start gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <h2 className="sr-only">Səhifələr</h2>
        <RecentTerminal />
        {cards.length === 0 && <p className="panel text-muted-foreground">Hələ səhifə yoxdur.</p>}
        {cards.map((card, i) => {
          const Icon = ICONS[i % ICONS.length]!;
          const total = card.direct.length + card.groups.reduce((n, g) => n + g.pages.length, 0);
          return (
            <div key={card.id} className="neon-card space-y-3 self-stretch" style={neon(i)}>
              <div className="flex items-center gap-3 sm:block sm:space-y-3">
                <div aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-(--neon) text-background">
                  <Icon className="size-5" />
                </div>
                <div>
                  <h3 className="text-lg font-semibold">{card.name}</h3>
                  <p className="font-mono text-xs text-muted-foreground">{total} səhifə</p>
                </div>
              </div>
              <PageLinks pages={card.direct} />
              {card.groups.filter((g) => g.pages.length > 0).map((group) => (
                <div key={group.id}>
                  <p className="text-sm font-medium">{group.name}</p>
                  <PageLinks pages={group.pages} />
                </div>
              ))}
            </div>
          );
        })}
      </div>
    </div>
  );
}
