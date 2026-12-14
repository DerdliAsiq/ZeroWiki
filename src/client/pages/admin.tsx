import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Confirm, ErrorText } from '@/components/common';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { type Output, trpc, type User } from '../trpc.ts';

export const ROLE_NAMES = { admin: 'Admin', mentor: 'Mentor', student: 'Tələbə' };
const STATUS_NAMES = { pending: 'Təsdiq gözləyir', active: 'Aktiv', disabled: 'Deaktiv' };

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
      <Table>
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
              <TableCell className="font-medium">{user.name}</TableCell>
              <TableCell>{user.email}</TableCell>
              <TableCell>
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
              <TableCell>
                <Badge variant="outline" className={user.status === 'pending' ? 'border-warning text-warning' : undefined}>
                  {STATUS_NAMES[user.status]}
                </Badge>
              </TableCell>
              <TableCell>
                <div className="flex gap-2">{actions(user)}</div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </section>
  );
}
