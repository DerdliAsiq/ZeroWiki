import { useMutation, useQuery } from '@tanstack/react-query';
import { Link, useLocation } from 'wouter';
import { Confirm, ErrorText } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Diff } from '../components/Diff.tsx';
import { trpc, type User } from '../trpc.ts';
import { canEdit, formatDate } from './wiki.tsx';

export function History({ id }: { id: number }) {
  const history = useQuery(trpc.pages.history.queryOptions({ id }));
  return (
    <div className="space-y-4">
      <h1 className="neon-title">Versiya tarixçəsi</h1>
      <p><Link href={`/p/${id}`} className="text-primary underline">Səhifəyə qayıt</Link></p>
      <ErrorText error={history.error} />
      <ul className="panel space-y-1 empty:hidden">
        {history.data?.map((r) => (
          <li key={r.version} className="glow-row flex flex-wrap items-baseline gap-x-4 gap-y-1 py-2">
            <Link href={`/p/${id}/history/${r.version}`} className="font-medium text-primary underline">Versiya {r.version}</Link>
            <span>{r.authorName}</span>
            <span className="text-sm text-muted-foreground">{formatDate(r.createdAt)}</span>
            {r.approvedByName && <span className="text-sm text-muted-foreground">təsdiq edən: {r.approvedByName}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function Revision({ id, version, user }: { id: number; version: number; user: User }) {
  const revision = useQuery(trpc.pages.revision.queryOptions({ id, version }));
  const page = useQuery(trpc.pages.get.queryOptions({ id }));
  const [, navigate] = useLocation();
  const revert = useMutation(trpc.pages.revert.mutationOptions({ onSuccess: () => navigate(`/p/${id}`) }));
  if (!revision.data) return revision.error ? <ErrorText error={revision.error} /> : <p role="status">Yüklənir…</p>;
  const { current, previous } = revision.data;

  return (
    <div className="space-y-4">
      <h1 className="neon-title">Versiya {version}: {current.title}</h1>
      <p><Link href={`/p/${id}/history`} className="text-primary underline">Tarixçəyə qayıt</Link></p>
      {canEdit(user) && page.data && page.data.version !== version && (
        <Confirm
          trigger={<Button variant="outline">Bu versiyaya qayıt</Button>}
          title={`Versiya ${version} bərpa edilsin?`}
          description="Bu versiyanın başlığı və mətni yeni versiya kimi yazılacaq. Tarixçə silinmir."
          action="Bərpa et"
          onConfirm={() => revert.mutate({ id, version, baseVersion: page.data.version })}
        />
      )}
      <ErrorText error={revert.error} />
      <h2>Əvvəlki versiyadan fərqi</h2>
      {previous && previous.title !== current.title && <p>Başlıq: {previous.title} → {current.title}</p>}
      <Diff before={previous?.content ?? ''} after={current.content} />
    </div>
  );
}
