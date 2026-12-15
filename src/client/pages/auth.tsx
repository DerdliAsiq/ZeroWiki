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
      <a href="/" className="text-center text-sm text-muted-foreground underline hover:text-foreground">Hesabsız oxumağa davam et</a>
    </main>
  );
}

/** E-postaya gelen 6 haneli kod. Şifre de istenir: kod tek başına bir kaydı doğrulamaz. */
function VerifyEmail({ email, password }: { email: string; password: string }) {
  const verify = useMutation(trpc.auth.verifyEmail.mutationOptions());
  const resend = useMutation(trpc.auth.resendCode.mutationOptions());
  if (verify.isSuccess) {
    return (
      <Alert>
        <AlertDescription>
          E-poçtunuz təsdiqləndi. Admin hesabınızı təsdiq etdikdən sonra daxil ola bilərsiniz.
          <a href="/login" className="text-primary underline">Giriş səhifəsinə qayıt</a>
        </AlertDescription>
      </Alert>
    );
  }
  return (
    <form className="space-y-4" onSubmit={onSubmit((v) => verify.mutate({ email, password, code: v.code! }))}>
      <p className="text-sm">
        {email} ünvanına göndərilən 6 rəqəmli kodu yazın. Gəlməyibsə, spam qovluğuna baxın və ya yenidən göndərin. Heç gəlmirsə,
        bu e-poçtla hesab artıq mövcud ola bilər.
      </p>
      <Field
        label="Təsdiq kodu" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}"
        maxLength={6} required autoFocus className="text-center font-mono text-2xl tracking-[0.4em]"
      />
      <ErrorText error={verify.error ?? resend.error} />
      {resend.isSuccess && <p role="status" className="text-sm text-success">Yeni kod göndərildi.</p>}
      <Button type="submit" className="w-full" disabled={verify.isPending}>Təsdiqlə</Button>
      <Button type="button" variant="ghost" className="w-full" disabled={resend.isPending} onClick={() => resend.mutate({ email, password })}>
        Kodu yenidən göndər
      </Button>
    </form>
  );
}

export function Login() {
  const login = useMutation(trpc.auth.login.mutationOptions({ onSuccess: enter }));
  if (login.error?.data?.code === 'PRECONDITION_FAILED' && login.variables) {
    return <Shell title="E-poçtu təsdiqləyin"><VerifyEmail {...login.variables} /></Shell>;
  }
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
    <Shell title={register.isSuccess ? 'E-poçtu təsdiqləyin' : 'Qeydiyyat'}>
      {register.isSuccess ? (
        <VerifyEmail email={register.variables.email} password={register.variables.password} />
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
