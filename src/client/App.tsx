import { useMutation, useQuery } from '@tanstack/react-query';
import { Menu, Moon, Sun } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link, Route, Switch, useLocation } from 'wouter';
import { onSubmit } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Audit, ROLE_NAMES, Users } from './pages/admin.tsx';
import { ChangePassword, Login, Register } from './pages/auth.tsx';
import { Recent, Search } from './pages/browse.tsx';
import { Categories } from './pages/categories.tsx';
import { History, Revision } from './pages/history.tsx';
import { ProposalList, ProposalView } from './pages/proposals.tsx';
import { canEdit, EditPage, NewPage, PageList, PageView } from './pages/wiki.tsx';
import { trpc, type User } from './trpc.ts';

function ThemeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains('dark'));
  const toggle = () => {
    document.documentElement.classList.toggle('dark', !dark);
    localStorage.setItem('theme', dark ? 'light' : 'dark');
    setDark(!dark);
  };
  return (
    <Button variant="ghost" size="icon" onClick={toggle} aria-label={dark ? 'Açıq tema' : 'Qaranlıq tema'}>
      {dark ? <Sun /> : <Moon />}
    </Button>
  );
}

function Layout({ user, children }: { user: User; children: ReactNode }) {
  const [path, navigate] = useLocation();
  // Menü yalnız açıldığı sayfada açık kalır.
  const [openAt, setOpenAt] = useState<string | null>(null);
  const open = openAt === path;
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
    ['/proposals', canEdit(user) ? 'Təkliflər' : 'Təkliflərim'],
  ];
  if (canEdit(user)) links.push(['/categories', 'Kateqoriyalar']);
  if (user.role === 'admin') links.push(['/admin', 'İstifadəçilər'], ['/admin/audit', 'Audit']);

  return (
    <>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-card focus:p-2">
        Əsas məzmuna keç
      </a>
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-4 gap-y-2 p-3">
          <Link href="/" className="font-mono font-bold">ZeroWiki</Link>
          <Button
            variant="ghost" size="icon" className="ml-auto md:hidden"
            aria-label="Menyu" aria-expanded={open} aria-controls="nav"
            onClick={() => setOpenAt(open ? null : path)}
          >
            <Menu />
          </Button>
          {/* Geniş ekranda: üst satırda arama ve hesap, altında menü. */}
          <div id="nav" className={`${open ? 'flex' : 'hidden'} w-full flex-col gap-3 md:contents`}>
            <nav aria-label="Əsas" className="flex flex-col gap-1 md:order-last md:w-full md:flex-row md:flex-wrap md:gap-x-5">
              {links.map(([href, label]) => (
                <Link
                  key={href} href={href} aria-current={path === href ? 'page' : undefined}
                  className="py-1 whitespace-nowrap hover:underline aria-[current=page]:font-semibold aria-[current=page]:text-primary"
                >
                  {label}
                </Link>
              ))}
            </nav>
            <div className="flex flex-wrap items-center gap-2 md:ml-auto">
              <form
                role="search"
                onSubmit={onSubmit((v) => navigate(`/search?q=${encodeURIComponent(v.q!.trim())}`))}
              >
                <Input type="search" name="q" aria-label="Səhifələrdə axtar" placeholder="Axtar…" maxLength={100} required className="w-48" />
              </form>
              <Link href="/account" className="text-sm hover:underline">{user.name} ({ROLE_NAMES[user.role]})</Link>
              <ThemeToggle />
              <Button variant="outline" size="sm" onClick={() => logout.mutate()}>Çıxış</Button>
            </div>
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="mx-auto max-w-6xl p-4 outline-none md:py-8">{children}</main>
    </>
  );
}

export function App() {
  const me = useQuery(trpc.auth.me.queryOptions());
  if (me.data === undefined) {
    return <p role="status" className="p-6">{me.error ? me.error.message : 'Yüklənir…'}</p>;
  }
  if (!me.data) {
    return (
      <Switch>
        <Route path="/register" component={Register} />
        <Route component={Login} />
      </Switch>
    );
  }
  const user = me.data;
  if (user.mustChangePassword) return <ChangePassword forced />;
  return (
    <Layout user={user}>
      <Switch>
        <Route path="/"><PageList user={user} /></Route>
        <Route path="/p/:id">{({ id }) => <PageView key={id} id={Number(id)} user={user} />}</Route>
        <Route path="/p/:id/edit">{({ id }) => <EditPage key={id} id={Number(id)} user={user} />}</Route>
        <Route path="/p/:id/history">{({ id }) => <History id={Number(id)} />}</Route>
        <Route path="/p/:id/history/:version">
          {({ id, version }) => <Revision key={`${id}-${version}`} id={Number(id)} version={Number(version)} user={user} />}
        </Route>
        <Route path="/new"><NewPage user={user} /></Route>
        <Route path="/proposals"><ProposalList user={user} /></Route>
        <Route path="/proposals/:id">{({ id }) => <ProposalView key={id} id={Number(id)} user={user} />}</Route>
        {canEdit(user) && <Route path="/categories" component={Categories} />}
        <Route path="/account"><ChangePassword /></Route>
        <Route path="/search" component={Search} />
        <Route path="/recent" component={Recent} />
        {user.role === 'admin' && <Route path="/admin"><Users me={user} /></Route>}
        {user.role === 'admin' && <Route path="/admin/audit" component={Audit} />}
        <Route><h1>Səhifə tapılmadı</h1></Route>
      </Switch>
    </Layout>
  );
}
