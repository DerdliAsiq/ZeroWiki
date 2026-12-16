import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { Confirm, ErrorText, Field } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { byteLength, LIMITS } from '../../shared/rules.ts';
import { Diff } from '../components/Diff.tsx';
import { DownloadMenu } from '../components/DownloadMenu.tsx';
import { Editor } from '../components/Editor.tsx';
import { Markdown } from '../components/Markdown.tsx';
import { type Output, trpc, type User } from '../trpc.ts';

export type Category = Output['categories']['list'][number];
export const canEdit = (user: User | null) => user?.role === 'admin';
// Elle biçimlenir: bazı tarayıcılarda "az-AZ" verisi yok ("M12" gibi çıkıyor).
export const formatDate = (value: string) => {
  const d = new Date(value);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
};

/** Üst kategoriler ve altlarındakiler, seçim listesi sırasıyla. */
export const categoryTree = (all: Category[]) =>
  all.filter((c) => c.parentId === null).map((top) => ({ ...top, children: all.filter((c) => c.parentId === top.id) }));

/** Üst kategoriler ve altları, seçim listesi seçenekleri olarak. */
export const CategoryOptions = ({ all }: { all: Category[] }) =>
  categoryTree(all).flatMap((top) => [
    <NativeSelectOption key={top.id} value={top.id}>{top.name}</NativeSelectOption>,
    ...top.children.map((c) => <NativeSelectOption key={c.id} value={c.id}>{`— ${c.name}`}</NativeSelectOption>),
  ]);

export function categoryName(all: Category[], id: number | null): string {
  const category = all.find((c) => c.id === id);
  if (!category) return 'Kateqoriyasız';
  const parent = all.find((c) => c.id === category.parentId);
  return parent ? `${parent.name} / ${category.name}` : category.name;
}

const FEEDBACK = [['useful', 'Faydalı oldu'], ['outdated', 'Köhnəlib']] as const;

/** Sayfa sonu oyları: sayılar herkese, düğmeler üyelere görünür. */
function Feedback({ id, member }: { id: number; member: boolean }) {
  const feedback = useQuery(trpc.pages.feedback.queryOptions({ id }));
  const vote = useMutation(trpc.pages.vote.mutationOptions());
  if (!feedback.data) return null;
  return (
    <section aria-label="Rəy" className="space-y-2 rounded-2xl border bg-card p-4">
      <div className="flex flex-wrap items-center gap-2">
        {FEEDBACK.map(([kind, label]) => {
          const on = feedback.data.mine.includes(kind);
          return member
            ? (
              <Button key={kind} size="sm" variant={on ? 'default' : 'outline'} aria-pressed={on} disabled={vote.isPending}
                onClick={() => vote.mutate({ id, kind, on: !on })}>
                {label} ({feedback.data[kind]})
              </Button>
            )
            : <span key={kind} className="text-sm text-muted-foreground">{label}: {feedback.data[kind]}</span>;
        })}
      </div>
      {!member && <p className="text-sm text-muted-foreground">Rəy bildirmək üçün daxil olun.</p>}
      <ErrorText error={vote.error} />
    </section>
  );
}

type Heading = { id: string; text: string; level: number };

const TocList = ({ toc }: { toc: Heading[] }) => (
  <ul className="mt-2 space-y-1 md:mt-0">
    {toc.map((h) => (
      <li key={h.id} style={{ paddingLeft: `${(h.level - 1) * 0.75}rem` }}>
        <a href={`#${h.id}`} className="text-muted-foreground transition-colors hover:text-primary hover:underline">{h.text}</a>
      </li>
    ))}
  </ul>
);

export function PageView({ id, user }: { id: number; user: User | null }) {
  const page = useQuery(trpc.pages.get.queryOptions({ id }));
  const categories = useQuery(trpc.categories.list.queryOptions());
  const [, navigate] = useLocation();
  const remove = useMutation(trpc.pages.delete.mutationOptions({ onSuccess: () => navigate('/') }));
  const body = useRef<HTMLDivElement>(null);
  const [toc, setToc] = useState<Heading[]>([]);
  // İçindekiler, işlenmiş başlıklardan okunur: Markdown'ı ikinci kez çözmeye gerek kalmaz.
  useEffect(() => {
    const headings = [...(body.current?.querySelectorAll('.doc :is(h1, h2, h3)[id^="h-"]') ?? [])];
    setToc(headings.map((h) => ({ id: h.id, text: h.textContent ?? '', level: Number(h.tagName[1]) })));
    if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  }, [page.data?.content]);
  if (!page.data) return page.error ? <ErrorText error={page.error} /> : <p role="status">Yüklənir…</p>;
  const { title, content, updatedAt, updatedByName, categoryId } = page.data;

  return (
    <article className="space-y-6">
      <header className="panel space-y-2">
        <p className="font-mono text-sm text-neon-green">{categoryName(categories.data ?? [], categoryId)}</p>
        <h1 className="text-4xl">{title}</h1>
        <p className="text-sm text-muted-foreground">
          {updatedByName}, {formatDate(updatedAt)}
        </p>
        <div className="flex flex-wrap gap-2">
          {user && <Button asChild size="sm"><Link href={`/p/${id}/edit`}>{canEdit(user) ? 'Redaktə et' : 'Dəyişiklik təklif et'}</Link></Button>}
          <DownloadMenu title={title} byline={`${updatedByName}, ${formatDate(updatedAt)}`} content={content} body={body} />
          {user?.role === 'admin' && (
            <Confirm
              trigger={<Button size="sm" variant="outline">Sil</Button>}
              title="Səhifə silinsin?"
              description={`"${title}" həmişəlik silinəcək.`}
              action="Sil"
              onConfirm={() => remove.mutate({ id })}
            />
          )}
        </div>
      </header>
      <ErrorText error={remove.error} />
      <div className="flex flex-col gap-6 xl:flex-row-reverse xl:justify-between">
        {toc.length > 1 && (
          <>
            <details className="rounded-2xl border bg-card px-4 py-3 text-sm md:hidden">
              <summary className="cursor-pointer font-semibold">Mündəricat</summary>
              <TocList toc={toc} />
            </details>
            <nav aria-label="Mündəricat" className="hidden shrink-0 self-start text-sm md:block xl:sticky xl:top-20 xl:w-56 xl:border-l xl:pl-4">
              <p className="mb-2 font-semibold">Mündəricat</p>
              <TocList toc={toc} />
            </nav>
          </>
        )}
        <div ref={body} className="min-w-0 flex-1 rounded-2xl border bg-card p-4 sm:p-8"><Markdown>{content}</Markdown></div>
      </div>
      <Feedback id={id} member={!!user} />
    </article>
  );
}

type Draft = { title: string; categoryId: number | null; content: string };

/** Çakışmada: güncel metinle kendi metnin farkı; kullanıcı bakmadan üzerine yazılmaz. */
function Conflict({ pageId, draft, onContinue }: { pageId: number; draft: Draft; onContinue: (version: number) => void }) {
  const page = useQuery(trpc.pages.get.queryOptions({ id: pageId }));
  if (!page.data || !page.isFetchedAfterMount) return <ErrorText error={page.error} />;
  const { title, content, version, updatedByName } = page.data;
  return (
    <section role="alert" className="space-y-3 rounded-md border-2 border-destructive p-4">
      <h2>Səhifə siz redaktə edərkən dəyişdirilib</h2>
      <p>
        {updatedByName} səhifəni dəyişib. Mətniniz saxlanmayıb, amma aşağıdakı sahədə qalır. “−” ilə işarələnən
        sətirlər cari mətndə var, sizin mətninizdə yoxdur: lazım olanları mətninizə əlavə edin.
      </p>
      {title !== draft.title && <p>Cari başlıq: {title}</p>}
      <Diff before={content} after={draft.content} />
      <Button type="button" onClick={() => onContinue(version)}>Fərqlərə baxdım, davam et</Button>
    </section>
  );
}

function PageForm({ initial, pageId, initialVersion, propose }: { initial: Draft; pageId?: number; initialVersion?: number; propose: boolean }) {
  const [draft, setDraft] = useState(initial);
  const [baseVersion, setBaseVersion] = useState(initialVersion);
  const [, navigate] = useLocation();
  const categories = useQuery(trpc.categories.list.queryOptions());
  const create = useMutation(trpc.pages.create.mutationOptions({ onSuccess: ({ id }) => navigate(`/p/${id}`) }));
  const update = useMutation(trpc.pages.update.mutationOptions({ onSuccess: () => navigate(`/p/${pageId}`) }));
  const send = useMutation(trpc.proposals.create.mutationOptions({ onSuccess: ({ id }) => navigate(`/proposals/${id}`) }));
  const saving = propose ? send : pageId ? update : create;
  const conflicted = !!pageId && saving.error?.data?.code === 'CONFLICT';
  const categoryField = useId();
  const dirty = draft.title !== initial.title || draft.content !== initial.content || draft.categoryId !== initial.categoryId;

  // Kaydedilmemiş yazı kaybolmasın: sekme kapatılırken veya başka sayfaya giden bağlantıda sorulur.
  // shortcut: tarayıcının geri düğmesi sorulmaz; gerekirse taslak sessionStorage'da saklanmalı.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    const leave = (e: MouseEvent) => {
      const link = (e.target as Element).closest('a[href]:not([target], [href^="#"])');
      if (link && !confirm('Saxlanmamış dəyişikliklər itəcək. Səhifədən çıxılsın?')) {
        e.preventDefault();
        e.stopPropagation();
      }
    };
    // Arama penceresinden sayfa değiştirme.
    const jump = (e: Event) => {
      if (!confirm('Saxlanmamış dəyişikliklər itəcək. Səhifədən çıxılsın?')) e.preventDefault();
    };
    addEventListener('beforeunload', warn);
    addEventListener('wiki:leave', jump);
    document.addEventListener('click', leave, true);
    return () => {
      removeEventListener('beforeunload', warn);
      removeEventListener('wiki:leave', jump);
      document.removeEventListener('click', leave, true);
    };
  }, [dirty]);

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (propose) send.mutate({ ...draft, pageId: pageId ?? null, baseVersion: baseVersion ?? null });
        else if (pageId) update.mutate({ ...draft, id: pageId, baseVersion: baseVersion! });
        else create.mutate(draft);
      }}
    >
      <h1>{propose ? (pageId ? 'Dəyişiklik təklif et' : 'Yeni səhifə təklif et') : pageId ? 'Səhifəni redaktə et' : 'Yeni səhifə'}</h1>
      {propose && <p className="text-sm text-muted-foreground">Təklif admin təsdiq etdikdən sonra dərc olunacaq.</p>}
      <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
        <Field label="Başlıq" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} required minLength={2} maxLength={150} />
        <div className="space-y-1.5">
          <Label htmlFor={categoryField}>Kateqoriya</Label>
          <NativeSelect
            id={categoryField}
            value={draft.categoryId ?? ''}
            onChange={(e) => setDraft({ ...draft, categoryId: e.target.value ? Number(e.target.value) : null })}
          >
            <NativeSelectOption value="">Kateqoriyasız</NativeSelectOption>
            <CategoryOptions all={categories.data ?? []} />
          </NativeSelect>
        </div>
      </div>
      <Editor value={draft.content} onChange={(content) => setDraft({ ...draft, content })} />
      {conflicted
        ? <Conflict pageId={pageId} draft={draft} onContinue={(version) => { setBaseVersion(version); saving.reset(); }} />
        : <ErrorText error={saving.error} />}
      <div className="flex gap-2">
        <Button type="submit" disabled={conflicted || saving.isPending || byteLength(draft.content) > LIMITS.pageBytes}>
          {propose ? 'Təsdiqə göndər' : 'Yadda saxla'}
        </Button>
        <Button asChild variant="ghost"><Link href={pageId ? `/p/${pageId}` : '/'}>Ləğv et</Link></Button>
      </div>
    </form>
  );
}

export const NewPage = ({ user }: { user: User }) => (
  <PageForm initial={{ title: '', categoryId: null, content: '' }} propose={!canEdit(user)} />
);

export function EditPage({ id, user }: { id: number; user: User }) {
  const page = useQuery({ ...trpc.pages.get.queryOptions({ id }), gcTime: 0 });
  // İlk yüklenen sürüm sabit kalır: sonradan yenilense de çakışma fark edilir.
  const [loaded, setLoaded] = useState<NonNullable<typeof page.data>>();
  if (!loaded && page.data && page.isFetchedAfterMount) setLoaded(page.data);
  if (!loaded) return page.error ? <ErrorText error={page.error} /> : <p role="status">Yüklənir…</p>;
  const { title, categoryId, content, version } = loaded;
  return <PageForm initial={{ title, categoryId, content }} pageId={id} initialVersion={version} propose={!canEdit(user)} />;
}
