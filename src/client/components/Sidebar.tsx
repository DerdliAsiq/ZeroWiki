import { useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'wouter';
import { trpc } from '../trpc.ts';
import { categoryTree } from '../pages/wiki.tsx';

/** Kategori ağacı ve sayfaları; açık sayfa işaretlidir. */
export function CategoryNav() {
  const [path] = useLocation();
  const pages = useQuery(trpc.pages.list.queryOptions());
  const categories = useQuery(trpc.categories.list.queryOptions());
  if (!pages.data || !categories.data) return null;

  const links = (categoryId: number | null) =>
    pages.data.filter((p) => p.categoryId === categoryId).map((p) => {
      const current = path === `/p/${p.id}` || path.startsWith(`/p/${p.id}/`);
      return (
        <li key={p.id}>
          <Link
            href={`/p/${p.id}`} aria-current={current ? 'page' : undefined}
            className="block border-l-2 border-transparent py-1 pl-3 text-muted-foreground transition-colors hover:text-primary aria-[current=page]:border-primary aria-[current=page]:bg-muted aria-[current=page]:text-primary"
          >
            {p.title}
          </Link>
        </li>
      );
    });
  const loose = links(null);

  return (
    <nav aria-label="Kateqoriyalar üzrə səhifələr" className="space-y-4 text-sm">
      {categoryTree(categories.data).map((top) => (
        <div key={top.id}>
          <p className="mb-1 font-semibold">{top.name}</p>
          <ul>{links(top.id)}</ul>
          {top.children.map((child) => (
            <div key={child.id} className="mt-2 pl-3">
              <p className="mb-1 font-medium text-muted-foreground">{child.name}</p>
              <ul>{links(child.id)}</ul>
            </div>
          ))}
        </div>
      ))}
      {loose.length > 0 && (
        <div>
          <p className="mb-1 font-semibold">Kateqoriyasız</p>
          <ul>{loose}</ul>
        </div>
      )}
    </nav>
  );
}
