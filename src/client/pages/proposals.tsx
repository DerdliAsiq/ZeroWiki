import { useMutation, useQuery } from '@tanstack/react-query';
import { useId } from 'react';
import { Link } from 'wouter';
import { Confirm, ErrorText, onSubmit } from '@/components/common';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { LIMITS } from '../../shared/rules.ts';
import { Diff } from '../components/Diff.tsx';
import { Markdown } from '../components/Markdown.tsx';
import { type Output, trpc, type User } from '../trpc.ts';
import { canEdit, categoryName, formatDate } from './wiki.tsx';

type Status = Output['proposals']['mine'][number]['status'];
const STATUS = {
  pending: ['Gözləyir', 'border-warning text-warning'],
  approved: ['Təsdiqlənib', 'border-success text-success'],
  rejected: ['Rədd edilib', 'border-destructive text-destructive'],
  withdrawn: ['Geri götürülüb', ''],
} as const;

const StatusBadge = ({ status }: { status: Status }) => (
  <Badge variant="outline" className={STATUS[status][1]}>{STATUS[status][0]}</Badge>
);

export function ProposalList({ user }: { user: User }) {
  const reviewer = canEdit(user);
  const pending = useQuery({ ...trpc.proposals.pending.queryOptions(), enabled: reviewer });
  const mine = useQuery({ ...trpc.proposals.mine.queryOptions(), enabled: !reviewer });
  const list = reviewer ? pending : mine;
  return (
    <div className="space-y-4">
      <h1>{reviewer ? 'Təsdiq gözləyən təkliflər' : 'Təkliflərim'}</h1>
      {!reviewer && <p className="text-sm text-muted-foreground">Eyni vaxtda ən çoxu {LIMITS.pendingPerStudent} gözləyən təklif.</p>}
      <ErrorText error={list.error} />
      {list.data?.length === 0 && <p className="text-muted-foreground">{reviewer ? 'Gözləyən təklif yoxdur.' : 'Hələ təklif göndərməmisiniz.'}</p>}
      <ul className="panel space-y-1 empty:hidden">
        {list.data?.map((p) => (
          <li key={p.id} className="glow-row flex flex-wrap items-center gap-x-4 gap-y-1 py-2">
            <Link href={`/proposals/${p.id}`} className="font-medium text-primary underline">{p.title}</Link>
            <span className="text-sm">{p.baseVersion === null ? 'Yeni səhifə' : 'Dəyişiklik'}</span>
            {'authorName' in p && <span className="text-sm">{p.authorName as string}</span>}
            <span className="text-sm text-muted-foreground">{formatDate(p.createdAt)}</span>
            <StatusBadge status={p.status} />
          </li>
        ))}
      </ul>
    </div>
  );
}

export function ProposalView({ id, user }: { id: number; user: User }) {
  const proposal = useQuery(trpc.proposals.get.queryOptions({ id }));
  const categories = useQuery(trpc.categories.list.queryOptions());
  const approve = useMutation(trpc.proposals.approve.mutationOptions());
  const reject = useMutation(trpc.proposals.reject.mutationOptions());
  const withdraw = useMutation(trpc.proposals.withdraw.mutationOptions());
  const reasonField = useId();
  if (!proposal.data) return proposal.error ? <ErrorText error={proposal.error} /> : <p role="status">Yüklənir…</p>;
  const p = proposal.data;
  const isNew = p.baseVersion === null;
  const category = (value: number | null) => categoryName(categories.data ?? [], value);

  return (
    <article className="space-y-4">
      <header className="space-y-2 border-b pb-3">
        <p className="text-sm text-muted-foreground">{isNew ? 'Yeni səhifə təklifi' : 'Dəyişiklik təklifi'}</p>
        <h1>{p.title}</h1>
        <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
          <span>{p.authorName}, {formatDate(p.createdAt)}</span>
          <StatusBadge status={p.status} />
          {p.pageId && <Link href={`/p/${p.pageId}`} className="text-primary underline">Səhifəyə bax</Link>}
        </p>
      </header>
      {p.status === 'rejected' && p.reason && (
        <Alert><AlertDescription className="text-foreground">Rədd səbəbi: {p.reason}</AlertDescription></Alert>
      )}
      {p.stale && (
        <Alert variant="destructive">
          <AlertDescription>
            Bu təklif göndəriləndən sonra səhifə dəyişib, ona görə təsdiqlənə bilməz.
            {canEdit(user) ? ' Səbəbini yazıb rədd edin.' : ' Geri götürüb cari mətn əsasında yenidən göndərin.'}
          </AlertDescription>
        </Alert>
      )}

      {p.status === 'pending' && (
        <>
        <h2>Dəyişikliklər</h2>
        {p.base && p.base.title !== p.title && <p>Başlıq: {p.base.title} → {p.title}</p>}
        {p.base && p.base.categoryId !== p.categoryId
          ? <p>Kateqoriya: {category(p.base.categoryId)} → {category(p.categoryId)}</p>
          : isNew && <p>Kateqoriya: {category(p.categoryId)}</p>}
        <Diff before={p.base?.content ?? ''} after={p.content} />
        </>
      )}
      <h2>Görünüş</h2>
      <div className="rounded-md border bg-card p-4"><Markdown>{p.content}</Markdown></div>

      <ErrorText error={approve.error ?? reject.error ?? withdraw.error} />
      {p.status === 'pending' && canEdit(user) && (
        <div className="space-y-4 border-t pt-4">
          <Button onClick={() => approve.mutate({ id })} disabled={p.stale || approve.isPending}>Təsdiqlə və dərc et</Button>
          <form className="max-w-xl space-y-2" onSubmit={onSubmit((v) => reject.mutate({ id, reason: v.reason! }))}>
            <Label htmlFor={reasonField}>Rədd səbəbi</Label>
            <Textarea id={reasonField} name="reason" required minLength={3} maxLength={1000} />
            <Button type="submit" variant="outline" disabled={reject.isPending}>Rədd et</Button>
          </form>
        </div>
      )}
      {p.status === 'pending' && p.authorId === user.id && (
        <Confirm
          trigger={<Button variant="outline">Təklifi geri götür</Button>}
          title="Təklif geri götürülsün?"
          description="Admin onu daha nəzərdən keçirməyəcək."
          action="Geri götür"
          onConfirm={() => withdraw.mutate({ id })}
        />
      )}
    </article>
  );
}
