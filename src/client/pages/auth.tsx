import { useMutation } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Link } from 'wouter';
import { ErrorText, Field, onSubmit } from '@/components/common';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { NetworkBackground } from '../components/NetworkBackground.tsx';
import { trpc } from '../trpc.ts';

const PASSWORD_HINT = 'Ən azı 12 simvol, hərf və rəqəm';
/** Tam yenileme: önceki kullanıcının önbelleği kalmaz. */
const enter = () => location.assign(['/login', '/register'].includes(location.pathname) ? '/' : location.href);

function Shell({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center gap-4 p-4">
      <NetworkBackground />
      <p className="text-center font-mono text-3xl font-bold">
        <span className="text-neon-green">&gt;_</span> <span className="gradient-text">ZeroWiki</span>
      </p>
      <h1 className="text-center text-2xl">{title}</h1>
      <Card className="bg-card/90 backdrop-blur dark:border-neon-blue/50 dark:shadow-[0_0_48px_-14px_var(--neon-blue)]">
        <CardContent>{children}</CardContent>
      </Card>
    </main>
  );
}

export function Login() {
  const login = useMutation(trpc.auth.login.mutationOptions({ onSuccess: enter }));
  return (
    <Shell title="Daxil olun">
      <form className="space-y-4" onSubmit={onSubmit((v) => login.mutate({ email: v.email!, password: v.password! }))}>
        <Field label="E-poçt" name="email" type="email" autoComplete="username" required />
        <Field label="Şifrə" name="password" type="password" autoComplete="current-password" required />
        <ErrorText error={login.error} />
        <Button type="submit" className="w-full" disabled={login.isPending}>Daxil ol</Button>
        <p className="text-sm">
          Hesabınız yoxdur? <Link href="/register" className="text-primary underline">Qeydiyyatdan keçin</Link>
        </p>
        <p className="text-sm text-muted-foreground">Şifrəni unutmusunuzsa, admindən müvəqqəti şifrə istəyin.</p>
      </form>
    </Shell>
  );
}

export function Register() {
  const register = useMutation(trpc.auth.register.mutationOptions());
  const [mismatch, setMismatch] = useState(false);
  return (
    <Shell title="Qeydiyyat">
      {register.isSuccess ? (
        <Alert>
          <AlertDescription>
            Müraciətiniz göndərildi. Admin təsdiq etdikdən sonra daxil ola bilərsiniz.
            <Link href="/login" className="text-primary underline">Giriş səhifəsinə qayıt</Link>
          </AlertDescription>
        </Alert>
      ) : (
        <form
          className="space-y-4"
          onSubmit={onSubmit((v) => {
            setMismatch(v.password !== v.repeat);
            if (v.password === v.repeat) register.mutate({ name: v.name!, email: v.email!, password: v.password! });
          })}
        >
          <Field label="Ad və soyad" name="name" autoComplete="name" required minLength={2} maxLength={100} />
          <Field label="E-poçt" name="email" type="email" autoComplete="email" required />
          <Field label="Şifrə" name="password" type="password" autoComplete="new-password" required hint={PASSWORD_HINT} />
          <Field label="Şifrə (təkrar)" name="repeat" type="password" autoComplete="new-password" required />
          <ErrorText error={mismatch ? { message: 'Şifrələr eyni deyil' } : register.error} />
          <Button type="submit" className="w-full" disabled={register.isPending}>Müraciət göndər</Button>
          <p className="text-sm">
            Hesabınız var? <Link href="/login" className="text-primary underline">Daxil olun</Link>
          </p>
        </form>
      )}
    </Shell>
  );
}

export function ChangePassword({ forced = false }: { forced?: boolean }) {
  const change = useMutation(trpc.auth.changePassword.mutationOptions());
  const logout = useMutation(trpc.auth.logout.mutationOptions({ onSuccess: () => location.assign('/login') }));
  const [mismatch, setMismatch] = useState(false);
  const body = (
    <form
      className="space-y-4"
      onSubmit={onSubmit((v) => {
        setMismatch(v.next !== v.repeat);
        if (v.next === v.repeat) change.mutate({ current: v.current!, next: v.next! });
      })}
    >
      {forced && <p className="text-sm">Davam etmək üçün müvəqqəti şifrəni yenisi ilə əvəz edin.</p>}
      <Field label="Cari şifrə" name="current" type="password" autoComplete="current-password" required />
      <Field label="Yeni şifrə" name="next" type="password" autoComplete="new-password" required hint={PASSWORD_HINT} />
      <Field label="Yeni şifrə (təkrar)" name="repeat" type="password" autoComplete="new-password" required />
      <ErrorText error={mismatch ? { message: 'Şifrələr eyni deyil' } : change.error} />
      {change.isSuccess && <p role="status" className="text-sm text-success">Şifrə dəyişdirildi.</p>}
      <div className="flex gap-2">
        <Button type="submit" disabled={change.isPending}>Şifrəni dəyiş</Button>
        {forced && <Button type="button" variant="ghost" onClick={() => logout.mutate()}>Çıxış</Button>}
      </div>
    </form>
  );
  if (forced) return <Shell title="Şifrəni dəyişin">{body}</Shell>;
  return (
    <div className="max-w-sm space-y-4">
      <h1>Şifrəni dəyişin</h1>
      {body}
    </div>
  );
}
