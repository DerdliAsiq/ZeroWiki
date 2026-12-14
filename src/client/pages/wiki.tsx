import { useMutation, useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { Confirm, ErrorText, Field } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { byteLength, LIMITS } from '../../shared/rules.ts';
import { Diff } from '../components/Diff.tsx';
import { Editor } from '../components/Editor.tsx';
import { Markdown } from '../components/Markdown.tsx';
import { type Output, trpc, type User } from '../trpc.ts';

export type Category = Output['categories']['list'][number];
export const canEdit = (user: User) => user.role !== 'student';
// Elle biçimlenir: bazı tarayıcılarda "az-AZ" verisi yok ("M12" gibi çıkıyor).
export const formatDate = (value: string) => {
  const d = new Date(value);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()} ${two(d.getHours())}:${two(d.getMinutes())}`;
};

/** Üst kategoriler ve altlarındakiler, seçim listesi sırasıyla. */
export const categoryTree = (all: Category[]) =>
  all.filter((c) => c.parentId === null).map((top) => ({ ...top, children: all.filter((c) => c.parentId === top.id) }));

export function categoryName(all: Category[], id: number | null): string {
  const category = all.find((c) => c.id === id);
  if (!category) return 'Kateqoriyasız';
  const parent = all.find((c) => c.id === category.parentId);
  return parent ? `${parent.name} / ${category.name}` : category.name;
}

export function PageList({ user }: { user: User }) {
  const pages = useQuery(trpc.pages.list.queryOptions());
  const categories = useQuery(trpc.categories.list.queryOptions());
  if (!pages.data || !categories.data) return <ErrorText error={pages.error ?? categories.error} />;

  const list = (categoryId: number | null) => {
    const items = pages.data.filter((p) => p.categoryId === categoryId);
    return items.length > 0 && (
      <ul className="space-y-1">
        {items.map((p) => (
          <li key={p.id}><Link href={`/p/${p.id}`} className="text-primary hover:underline">{p.title}</Link></li>
        ))}
      </ul>
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1>Səhifələr</h1>
        <Button asChild><Link href="/new">{canEdit(user) ? 'Yeni səhifə' : 'Yeni səhifə təklif et'}</Link></Button>
      </div>
      {pages.data.length === 0 && <p className="text-muted-foreground">Hələ səhifə yoxdur.</p>}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {categoryTree(categories.data).map((top) => (
          <section key={top.id} className="space-y-2 border-t-2 border-primary pt-2">
            <h2>{top.name}</h2>
            {list(top.id)}
            {top.children.map((child) => (
              <div key={child.id} className="space-y-1 pl-3">
                <h3 className="font-semibold">{child.name}</h3>
                {list(child.id)}
              </div>
            ))}
          </section>
        ))}
        {pages.data.some((p) => p.categoryId === null) && (
          <section className="space-y-2 border-t-2 pt-2">
            <h2>Kateqoriyasız</h2>
            {list(null)}
          </section>
        )}
      </div>
    </div>
  );
}

export function PageView({ id, user }: { id: number; user: User }) {
  const page = useQuery(trpc.pages.get.queryOptions({ id }));
  const categories = useQuery(trpc.categories.list.queryOptions());
  const [, navigate] = useLocation();
  const remove = useMutation(trpc.pages.delete.mutationOptions({ onSuccess: () => navigate('/') }));
  const body = useRef<HTMLDivElement>(null);
  const [toc, setToc] = useState<{ id: string; text: string; level: number }[]>([]);
  // İçindekiler, işlenmiş başlıklardan okunur: Markdown'ı ikinci kez çözmeye gerek kalmaz.
  useEffect(() => {
    const headings = [...(body.current?.querySelectorAll('.doc :is(h1, h2, h3)[id^="h-"]') ?? [])];
    setToc(headings.map((h) => ({ id: h.id, text: h.textContent ?? '', level: Number(h.tagName[1]) })));
    if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  }, [page.data?.content]);
  if (!page.data) return page.error ? <ErrorText error={page.error} /> : <p role="status">Yüklənir…</p>;
  const { title, content, version, updatedAt, updatedByName, categoryId } = page.data;

  return (
    <article className="space-y-4">
      <header className="space-y-2 border-b pb-3">
        <p className="text-sm text-muted-foreground">{categoryName(categories.data ?? [], categoryId)}</p>
        <h1>{title}</h1>
        <p className="text-sm text-muted-foreground">
          Versiya {version}, {updatedByName}, {formatDate(updatedAt)}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm"><Link href={`/p/${id}/edit`}>{canEdit(user) ? 'Redaktə et' : 'Dəyişiklik təklif et'}</Link></Button>
          <Button asChild size="sm" variant="outline"><Link href={`/p/${id}/history`}>Tarixçə</Link></Button>
          {user.role === 'admin' && (
            <Confirm
              trigger={<Button size="sm" variant="outline">Sil</Button>}
              title="Səhifə silinsin?"
              description={`"${title}" və bütün versiyaları həmişəlik silinəcək.`}
              action="Sil"
              onConfirm={() => remove.mutate({ id })}
            />
          )}
        </div>
      </header>
      <ErrorText error={remove.error} />
      <div className="flex flex-col gap-6 lg:flex-row-reverse lg:justify-between">
        {toc.length > 1 && (
          <nav aria-label="Mündəricat" className="shrink-0 self-start text-sm lg:sticky lg:top-4 lg:w-64 lg:border-l lg:pl-4">
            <p className="mb-2 font-semibold">Mündəricat</p>
            <ul className="space-y-1">
              {toc.map((h) => (
                <li key={h.id} style={{ paddingLeft: `${(h.level - 1) * 0.75}rem` }}>
                  <a href={`#${h.id}`} className="hover:underline">{h.text}</a>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <div ref={body} className="min-w-0 flex-1"><Markdown>{content}</Markdown></div>
      </div>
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
        {updatedByName} yeni versiya ({version}) yazıb. Mətniniz saxlanmayıb, amma aşağıdakı sahədə qalır. “−” ilə işarələnən
        sətirlər cari versiyada var, sizin mətninizdə yoxdur: lazım olanları mətninizə əlavə edin.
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
    addEventListener('beforeunload', warn);
    document.addEventListener('click', leave, true);
    return () => {
      removeEventListener('beforeunload', warn);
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
      {propose && <p className="text-sm text-muted-foreground">Təklif mentor təsdiq etdikdən sonra dərc olunacaq.</p>}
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
            {categoryTree(categories.data ?? []).flatMap((top) => [
              <NativeSelectOption key={top.id} value={top.id}>{top.name}</NativeSelectOption>,
              ...top.children.map((c) => <NativeSelectOption key={c.id} value={c.id}>{`— ${c.name}`}</NativeSelectOption>),
            ])}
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
