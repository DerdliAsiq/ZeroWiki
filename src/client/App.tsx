import { useMutation, useQuery } from '@tanstack/react-query';
import { Menu, Search as SearchIcon, X } from 'lucide-react';
import { Dialog } from 'radix-ui';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, Route, Switch, useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { CommandPalette } from './components/CommandPalette.tsx';
import { CategoryNav } from './components/Sidebar.tsx';
import { Audit, ROLE_NAMES, Users } from './pages/admin.tsx';
import { ChangePassword, Login, Register } from './pages/auth.tsx';
import { Outdated, Recent, Search } from './pages/browse.tsx';
import { Categories } from './pages/categories.tsx';
import { History, Revision } from './pages/history.tsx';
import { Home } from './pages/home.tsx';
import { ProposalList, ProposalView } from './pages/proposals.tsx';
import { canEdit, EditPage, NewPage, PageView } from './pages/wiki.tsx';
import { trpc, type User } from './trpc.ts';

const NAV_LINK =
  'rounded-full px-3 py-1.5 text-sm whitespace-nowrap text-muted-foreground transition-colors hover:bg-muted hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:text-primary';

function Layout({ user, onSearch, children }: { user: User | null; onSearch: () => void; children: ReactNode }) {
  const [path] = useLocation();
  // Menü yalnız açıldığı sayfada açık kalır.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const logout = useMutation(trpc.auth.logout.mutationOptions({ onSuccess: () => location.assign('/login') }));

  // Sayfa değişince başa dön ve odağı içeriğe taşı (klavye ve ekran okuyucu için).
  const shown = useRef(path);
  useEffect(() => {
    if (shown.current === path) return;
    shown.current = path;
    scrollTo(0, 0);
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [path]);

  const links: [string, string][] = [
    ['/', 'Səhifələr'],
    ['/recent', 'Son dəyişikliklər'],
  ];
  if (user) links.push(['/proposals', canEdit(user) ? 'Təkliflər' : 'Təkliflərim']);
  if (canEdit(user)) links.push(['/categories', 'Kateqoriyalar'], ['/outdated', 'Köhnə səhifələr']);
  if (user?.role === 'admin') links.push(['/admin', 'İstifadəçilər'], ['/admin/audit', 'Audit']);
  const nav = links.map(([href, label]) => (
    <Link key={href} href={href} aria-current={path === href ? 'page' : undefined} className={NAV_LINK}>{label}</Link>
  ));
  const account = user
    ? <Link href="/account" className="text-sm text-muted-foreground hover:text-primary">{user.name} ({ROLE_NAMES[user.role]})</Link>
    : <Link href="/login" className="text-sm text-muted-foreground hover:text-primary">Daxil ol</Link>;
  const exit = user
    ? <Button variant="outline" size="sm" onClick={() => logout.mutate()}>Çıxış</Button>
    : <Button asChild size="sm"><Link href="/register">Qeydiyyat</Link></Button>;

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-card focus:p-2">
        Əsas məzmuna keç
      </a>
      {/* Havada duran yuvarlak çubuk. */}
      <header className="sticky top-3 z-40 mx-auto mt-3 w-[calc(100%-1.5rem)] max-w-7xl rounded-[1.75rem] border bg-card/70 backdrop-blur-lg dark:border-white/10 dark:shadow-[0_8px_40px_-20px_var(--neon-blue)]">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2">
          <Link href="/" className="font-mono text-lg font-bold whitespace-nowrap">
            <span aria-hidden="true" className="text-neon-green">&gt;_</span> ZeroWiki
          </Link>
          {/* Orta genişlikte menü ikinci satıra iner; telefonda çekmeceye. */}
          <nav aria-label="Əsas" className="order-last hidden w-full flex-wrap gap-1 lg:flex xl:order-none xl:w-auto">{nav}</nav>
          <div className="ml-auto flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={onSearch} aria-keyshortcuts="Control+K" aria-label="Axtar">
              <SearchIcon aria-hidden="true" />
              <span className="hidden sm:inline">Axtar</span>
              <kbd className="hidden rounded border px-1 font-mono text-[11px] text-muted-foreground sm:inline">Ctrl K</kbd>
            </Button>
            {user
              ? <span className="hidden lg:block">{account}</span>
              : <Button asChild variant="outline" size="sm"><Link href="/login">Daxil ol</Link></Button>}
            <span className={user ? 'hidden lg:block' : 'hidden sm:block'}>{exit}</span>
            <Dialog.Root open={openAt === path} onOpenChange={(open) => setOpenAt(open ? path : null)}>
              <Dialog.Trigger asChild>
                <Button variant="ghost" size="icon" className="lg:hidden" aria-label="Menyu"><Menu /></Button>
              </Dialog.Trigger>
              <Dialog.Portal>
                <Dialog.Overlay className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm" />
                <Dialog.Content
                  className="fixed inset-y-0 right-0 z-50 flex w-[min(20rem,85vw)] flex-col gap-4 overflow-y-auto border-l border-primary bg-popover p-4 dark:shadow-[0_0_40px_-10px_var(--neon-green)]"
                  // Açık sayfanın bağlantısına basılınca da kapansın.
                  onClick={(e) => { if ((e.target as Element).closest('a')) setOpenAt(null); }}
                >
                  <div className="flex items-center justify-between">
                    <Dialog.Title className="font-semibold">Menyu</Dialog.Title>
                    <Dialog.Close asChild><Button variant="ghost" size="icon" aria-label="Bağla"><X /></Button></Dialog.Close>
                  </div>
                  <Dialog.Description className="sr-only">Bölmələr və səhifələr</Dialog.Description>
                  <nav aria-label="Əsas" className="flex flex-col gap-1">{nav}</nav>
                  <div className="flex items-center justify-between gap-2 border-y py-3">{account}{exit}</div>
                  <CategoryNav />
                </Dialog.Content>
              </Dialog.Portal>
            </Dialog.Root>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-7xl p-4 outline-none md:py-8">{children}</main>
    </>
  );
}

/** Solda kategori menüsü olan okuma düzeni. */
function Docs({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
      <aside className="hidden lg:block">
        <div className="panel sticky top-32 max-h-[calc(100dvh-9rem)] overflow-y-auto sm:p-4 xl:top-24"><CategoryNav /></div>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

// Hesapsız da açılan adresler; geri kalanı giriş ekranına düşer (sunucu da ayrıca denetler).
const PUBLIC_PATH = /^\/($|search$|recent$|p\/\d+$)/;

export function App() {
  const me = useQuery(trpc.auth.me.queryOptions());
  const [path] = useLocation();
  const [searching, setSearching] = useState(false);
  if (me.data === undefined) {
    return <p role="status" className="p-6">{me.error ? me.error.message : 'Yüklənir…'}</p>;
  }
  const user = me.data;
  if (!user && !PUBLIC_PATH.test(path)) return path === '/register' ? <Register /> : <Login />;
  if (user?.mustChangePassword) return <ChangePassword forced />;
  return (
    <Layout user={user} onSearch={() => setSearching(true)}>
      <CommandPalette open={searching} onOpenChange={setSearching} />
      <Switch>
        <Route path="/"><Home user={user} onSearch={() => setSearching(true)} /></Route>
        <Route path="/p/:id">{({ id }) => <Docs><PageView key={id} id={Number(id)} user={user} /></Docs>}</Route>
        <Route path="/search" component={Search} />
        <Route path="/recent"><Recent member={!!user} /></Route>
        {user && <Route path="/p/:id/edit">{({ id }) => <EditPage key={id} id={Number(id)} user={user} />}</Route>}
        {user && <Route path="/p/:id/history">{({ id }) => <Docs><History id={Number(id)} /></Docs>}</Route>}
        {user && (
          <Route path="/p/:id/history/:version">
            {({ id, version }) => <Docs><Revision key={`${id}-${version}`} id={Number(id)} version={Number(version)} user={user} /></Docs>}
          </Route>
        )}
        {user && <Route path="/new"><NewPage user={user} /></Route>}
        {user && <Route path="/proposals"><ProposalList user={user} /></Route>}
        {user && <Route path="/proposals/:id">{({ id }) => <ProposalView key={id} id={Number(id)} user={user} />}</Route>}
        {canEdit(user) && <Route path="/categories" component={Categories} />}
        {canEdit(user) && <Route path="/outdated" component={Outdated} />}
        {user && <Route path="/account"><ChangePassword /></Route>}
        {user?.role === 'admin' && <Route path="/admin"><Users me={user} /></Route>}
        {user?.role === 'admin' && <Route path="/admin/audit" component={Audit} />}
        <Route><h1>Səhifə tapılmadı</h1></Route>
      </Switch>
    </Layout>
  );
}
