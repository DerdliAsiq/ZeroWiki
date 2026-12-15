import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Confirm, ErrorText } from '@/components/common';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { type Output, trpc, type User } from '../trpc.ts';
import { formatDate } from './wiki.tsx';

export const ROLE_NAMES = { admin: 'Admin', mentor: 'Mentor', student: 'Tələbə' };
const STATUS_NAMES = { pending: 'Təsdiq gözləyir', active: 'Aktiv', disabled: 'Deaktiv' };

function Usage() {
  const usage = useQuery(trpc.admin.usage.queryOptions());
  if (!usage.data) return <ErrorText error={usage.error} />;
  const { bytes, maxBytes, pages, maxPages } = usage.data;
  const mb = (n: number) => (n / 1024 / 1024).toFixed(1);
  return (
    <div className="neon-card max-w-md space-y-2">
      <label htmlFor="db-usage" className="font-medium">Verilənlər bazasının istifadəsi</label>
      <progress id="db-usage" className="block h-2 w-full overflow-hidden rounded-full [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary" value={bytes} max={maxBytes} />
      <p className="text-sm text-muted-foreground">{mb(bytes)} MB / {maxBytes / 1024 / 1024} MB, {pages} / {maxPages} səhifə</p>
    </div>
  );
}

const ACTIONS: Record<string, string> = {
  approve_user: 'İstifadəçi təsdiqləndi',
  reject_user: 'Müraciət rədd edildi',
  role_change: 'Rol dəyişdirildi',
  enable_user: 'Hesab aktiv edildi',
  disable_user: 'Hesab deaktiv edildi',
  reset_password: 'Şifrə sıfırlandı',
  approve_proposal: 'Təklif təsdiqləndi',
  reject_proposal: 'Təklif rədd edildi',
  delete_page: 'Səhifə silindi',
  delete_category: 'Kateqoriya silindi',
};

export function Audit() {
  const audit = useQuery(trpc.admin.audit.queryOptions());
  const describe = ({ details }: Output['admin']['audit'][number]) => {
    const { title, name, email, from, to } = details;
    const role = (value: string | number) => ROLE_NAMES[value as User['role']];
    return [title ?? name ?? email, from && `${role(from)} → ${role(to!)}`].filter(Boolean).join(', ');
  };
  return (
    <section className="space-y-4">
      <h1>Audit jurnalı</h1>
      <p className="text-sm text-muted-foreground">Son 200 qeyd.</p>
      <ErrorText error={audit.error} />
      <div className="panel">
      <Table className="stack-table">
        <TableHeader>
          <TableRow>
            <TableHead>Vaxt</TableHead>
            <TableHead>Kim</TableHead>
            <TableHead>Əməliyyat</TableHead>
            <TableHead>Nə üzərində</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {audit.data?.map((entry) => (
            <TableRow key={entry.id}>
              <TableCell data-label="Vaxt">{formatDate(entry.createdAt)}</TableCell>
              <TableCell data-label="Kim">{entry.actorName}</TableCell>
              <TableCell data-label="Əməliyyat">{ACTIONS[entry.action] ?? entry.action}</TableCell>
              <TableCell data-label="Nə üzərində">{describe(entry)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </div>
    </section>
  );
}

export function Users({ me }: { me: User }) {
  const users = useQuery(trpc.users.list.queryOptions());
  const approve = useMutation(trpc.users.approve.mutationOptions());
  const reject = useMutation(trpc.users.reject.mutationOptions());
  const setRole = useMutation(trpc.users.setRole.mutationOptions());
  const setActive = useMutation(trpc.users.setActive.mutationOptions());
  const reset = useMutation(trpc.users.resetPassword.mutationOptions());
  const [temp, setTemp] = useState<{ email: string; password: string } | null>(null);
  const error = users.error ?? approve.error ?? reject.error ?? setRole.error ?? setActive.error ?? reset.error;

  const actions = (user: Output['users']['list'][number]) => {
    if (user.id === me.id) return <span className="text-sm text-muted-foreground">Sizin hesabınız</span>;
    if (user.status === 'pending') {
      return (
        <>
          <Button size="sm" onClick={() => approve.mutate({ id: user.id })}>Təsdiqlə</Button>
          <Confirm
            trigger={<Button size="sm" variant="outline">Rədd et</Button>}
            title="Müraciət rədd edilsin?"
            description={`${user.email} müraciəti silinəcək.`}
            action="Rədd et"
            onConfirm={() => reject.mutate({ id: user.id })}
          />
        </>
      );
    }
    return (
      <>
        {user.status === 'active' ? (
          <Confirm
            trigger={<Button size="sm" variant="outline">Deaktiv et</Button>}
            title="Hesab deaktiv edilsin?"
            description={`${user.email} daxil ola bilməyəcək.`}
            action="Deaktiv et"
            onConfirm={() => setActive.mutate({ id: user.id, active: false })}
          />
        ) : (
          <Button size="sm" variant="outline" onClick={() => setActive.mutate({ id: user.id, active: true })}>Aktiv et</Button>
        )}
        <Confirm
          trigger={<Button size="sm" variant="outline">Şifrəni sıfırla</Button>}
          title="Müvəqqəti şifrə yaradılsın?"
          description={`${user.email} üçün köhnə şifrə və açıq sessiyalar ləğv ediləcək.`}
          action="Sıfırla"
          onConfirm={() => reset.mutate({ id: user.id }, { onSuccess: ({ password }) => setTemp({ email: user.email, password }) })}
        />
      </>
    );
  };

  return (
    <section className="space-y-4">
      <Usage />
      <h1>İstifadəçilər</h1>
      <ErrorText error={error} />
      {temp && (
        <Alert role="status">
          <AlertDescription>
            {temp.email} üçün müvəqqəti şifrə (yalnız bir dəfə göstərilir):
            <code className="rounded-sm bg-muted px-2 py-1 font-mono text-foreground select-all">{temp.password}</code>
            <Button size="sm" variant="ghost" onClick={() => setTemp(null)}>Bağla</Button>
          </AlertDescription>
        </Alert>
      )}
      <div className="panel">
      <Table className="stack-table">
        <TableHeader>
          <TableRow>
            <TableHead>Ad</TableHead>
            <TableHead>E-poçt</TableHead>
            <TableHead>Rol</TableHead>
            <TableHead>Vəziyyət</TableHead>
            <TableHead>Əməliyyatlar</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {users.data?.map((user) => (
            <TableRow key={user.id}>
              <TableCell data-label="Ad" className="font-medium">{user.name}</TableCell>
              <TableCell data-label="E-poçt">{user.email}</TableCell>
              <TableCell data-label="Rol">
                <NativeSelect
                  aria-label={`${user.name} üçün rol`}
                  value={user.role}
                  disabled={user.id === me.id}
                  onChange={(e) => setRole.mutate({ id: user.id, role: e.target.value as User['role'] })}
                >
                  {Object.entries(ROLE_NAMES).map(([value, name]) => (
                    <NativeSelectOption key={value} value={value}>{name}</NativeSelectOption>
                  ))}
                </NativeSelect>
              </TableCell>
              <TableCell data-label="Vəziyyət">
                <Badge variant="outline" className={user.status === 'pending' ? 'border-warning text-warning' : undefined}>
                  {STATUS_NAMES[user.status]}
                </Badge>
              </TableCell>
              <TableCell data-label="Əməliyyatlar">
                <div className="flex flex-wrap justify-end gap-2 md:justify-start">{actions(user)}</div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
      </div>
    </section>
  );
}
