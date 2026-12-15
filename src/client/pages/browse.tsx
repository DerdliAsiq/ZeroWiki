import { useQuery } from '@tanstack/react-query';
import { Link, useSearchParams } from 'wouter';
import { ErrorText } from '@/components/common';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { trpc } from '../trpc.ts';
import { CategoryOptions, categoryName, formatDate } from './wiki.tsx';

export function Search() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q')?.slice(0, 100) ?? '';
  const categoryId = Number(params.get('c')) || undefined;
  const results = useQuery(trpc.pages.search.queryOptions({ q, categoryId }));
  const categories = useQuery(trpc.categories.list.queryOptions());
  return (
    <div className="space-y-4">
      <h1>{q ? `"${q}" üzrə axtarış` : 'Axtarış'}</h1>
      <NativeSelect
        aria-label="Kateqoriya"
        className="max-w-xs"
        value={categoryId ?? ''}
        onChange={(e) => setParams((p) => { e.target.value ? p.set('c', e.target.value) : p.delete('c'); return p; }, { replace: true })}
      >
        <NativeSelectOption value="">Bütün kateqoriyalar</NativeSelectOption>
        <CategoryOptions all={categories.data ?? []} />
      </NativeSelect>
      <ErrorText error={results.error} />
      {results.data && (
        <p role="status" className="text-sm text-muted-foreground">
          {results.data.length === 0 ? 'Heç nə tapılmadı. Daha qısa söz yazıb yoxlayın.' : `${results.data.length} səhifə`}
        </p>
      )}
      <ul className="panel space-y-1 empty:hidden">
        {results.data?.map((p) => (
          <li key={p.id} className="glow-row py-2">
            <Link href={`/p/${p.id}`} className="font-medium text-primary underline">{p.title}</Link>
            <p className="text-sm text-muted-foreground">{categoryName(categories.data ?? [], p.categoryId)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Recent({ member }: { member: boolean }) {
  const changes = useQuery(trpc.pages.recent.queryOptions());
  return (
    <div className="space-y-4">
      <h1>Son dəyişikliklər</h1>
      <ErrorText error={changes.error} />
      {changes.data?.length === 0 && <p className="text-muted-foreground">Hələ dəyişiklik yoxdur.</p>}
      <ul className="panel space-y-1 empty:hidden">
        {changes.data?.map((c) => (
          <li key={`${c.pageId}-${c.version}`} className="glow-row flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2">
            <Link href={`/p/${c.pageId}`} className="font-medium text-primary underline">{c.title}</Link>
            {member
              ? <Link href={`/p/${c.pageId}/history/${c.version}`} className="text-sm underline">Versiya {c.version}</Link>
              : <span className="text-sm">Versiya {c.version}</span>}
            <span className="text-sm">{c.authorName}</span>
            <span className="text-sm text-muted-foreground">{formatDate(c.createdAt)}</span>
            {c.approvedByName && <span className="text-sm text-muted-foreground">təsdiq edən: {c.approvedByName}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Mentor ve admin için: üyelerin "köhnəlib" dediği sayfalar. Sayfa yeniden yazılınca listeden düşer. */
export function Outdated() {
  const list = useQuery(trpc.pages.outdated.queryOptions());
  const categories = useQuery(trpc.categories.list.queryOptions());
  return (
    <div className="space-y-4">
      <h1>Köhnə səhifələr</h1>
      <ErrorText error={list.error} />
      {list.data?.length === 0 && <p className="text-muted-foreground">Köhnəlib deyilən səhifə yoxdur.</p>}
      <ul className="panel space-y-1 empty:hidden">
        {list.data?.map((p) => (
          <li key={p.id} className="glow-row flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2">
            <Link href={`/p/${p.id}`} className="font-medium text-primary underline">{p.title}</Link>
            <span className="text-sm text-muted-foreground">{categoryName(categories.data ?? [], p.categoryId)}</span>
            <span className="text-sm">{p.votes} səs</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
