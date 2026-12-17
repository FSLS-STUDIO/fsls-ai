import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, LockKeyhole, MailCheck } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { FslsBrand } from '@/components/FslsBrand';
import { Button } from '@/components/ui/button';
import '@/components/fsls.css';
import { Input } from '@/components/ui/input';
import { authClient, useAuthSession } from '@/lib/auth-client';

export default function AuthPage() {
  const { pathname } = useLocation();
  return <AccountForm key={pathname} mode={pathname.split('/').at(-1) ?? 'sign-in'} />;
}

function AccountForm({ mode }: { mode: string }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { data } = useAuthSession();
  const signingUp = mode === 'sign-up';
  const verifying = mode === 'verify-email';
  const [email, setEmail] = useState(params.get('email') ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const verifyPath = `/auth/verify-email?email=${encodeURIComponent(email.trim())}`;

  if (data?.user.emailVerified) return <Navigate to="/" replace />;
  if (verifying && !email) return <Navigate to="/auth/sign-up" replace />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const address = email.trim();
      if (verifying) {
        const result = await authClient.emailOtp.verifyEmail({ email: address, otp: String(fields.get('otp')).trim() });
        if (result.error) throw new Error(result.error.message || 'Invalid or expired verification code.');
        const session = await authClient.getSession({ query: { disableCookieCache: true } });
        navigate(session.data?.user?.emailVerified ? '/' : `/auth/sign-in?verified=1&email=${encodeURIComponent(address)}`, { replace: true });
      } else if (signingUp) {
        const result = await authClient.signUp.email({ name: String(fields.get('name')).trim(), email: address, password: String(fields.get('password')) });
        if (result.error) throw new Error(result.error.message || 'Could not create an account.');
        navigate(result.data?.user?.emailVerified ? '/' : verifyPath, { replace: true });
      } else {
        const result = await authClient.signIn.email({ email: address, password: String(fields.get('password')) });
        if (result.error?.code === 'EMAIL_NOT_VERIFIED' || (result.data?.user && !result.data.user.emailVerified)) {
          navigate(verifyPath, { replace: true });
        } else if (result.error) {
          throw new Error(result.error.message || 'Could not sign in.');
        } else {
          navigate('/', { replace: true });
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await authClient.emailOtp.sendVerificationOtp({ email: email.trim(), type: 'email-verification' });
      if (result.error) throw new Error(result.error.message || 'Could not resend the code.');
      setNotice('A new code was sent. Check your inbox.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resend the code.');
    } finally {
      setBusy(false);
    }
  }

  const inputStyle = 'h-12 rounded-xl border-[var(--line)] bg-[var(--paper)] px-4 text-[var(--ink)] focus-visible:ring-[var(--runway)]';
  return (
    <main className="fsls-theme min-h-dvh bg-[var(--paper)] px-5 py-7 font-sans sm:px-10">
      <Link to="/" className="inline-flex items-center gap-2 rounded-lg text-sm font-semibold text-[var(--runway)] hover:underline"><ArrowLeft size={17} /> Back to chat</Link>
      <div className="mx-auto mt-10 grid max-w-[820px] overflow-hidden rounded-[28px] fsls-glass shadow-[0_18px_55px_#0007] md:mt-16 md:grid-cols-[0.8fr_1fr]">
        <div className="fsls-grid hidden flex-col items-center justify-center border-r border-[var(--line)] bg-[var(--sidebar-surface)] p-8 md:flex">
          <FslsBrand className="w-full max-w-[230px]" />
          <p className="mt-4 text-center text-sm font-medium text-[var(--muted-ink)]">Your Flight Simulation Live Intelligence Studio assistant.</p>
        </div>
        <section className="p-7 sm:p-10" aria-labelledby="account-title">
          <div className="mb-6 flex items-center gap-2.5 font-bold"><FslsBrand className="size-9" /> FSLS AI</div>
          <div className="mb-3 inline-flex rounded-xl bg-cyan-400/10 p-2.5 text-[var(--runway)]">{verifying ? <MailCheck size={20} /> : <LockKeyhole size={20} />}</div>
          <h1 id="account-title" className="text-3xl font-bold tracking-tight">{verifying ? 'Verify your email' : signingUp ? 'Create your account' : 'Welcome back'}</h1>
          <p className="mt-2 break-words text-sm leading-6 text-[var(--muted-ink)]">{verifying ? <>Enter the code sent to <strong>{email}</strong>.</> : 'Sign in to chat with FSLS AI and find your conversations on any device.'}</p>
          <form className="mt-6 space-y-4" onSubmit={submit}>
            {signingUp && <label className="block space-y-1.5 text-sm font-semibold"><span>Name</span><Input className={inputStyle} name="name" autoComplete="name" maxLength={100} required /></label>}
            {!verifying && <><label className="block space-y-1.5 text-sm font-semibold"><span>Email address</span><Input className={inputStyle} type="email" name="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label><label className="block space-y-1.5 text-sm font-semibold"><span>Password</span><Input className={inputStyle} type="password" name="password" autoComplete={signingUp ? 'new-password' : 'current-password'} minLength={signingUp ? 8 : undefined} maxLength={128} required /></label></>}
            {verifying && <label className="block space-y-1.5 text-sm font-semibold"><span>Verification code</span><Input className={inputStyle} name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>}
            {error && <p role="alert" className="rounded-xl bg-rose-400/10 px-3 py-2 text-sm text-rose-200">{error}</p>}
            {(notice || params.get('verified') === '1') && <p role="status" className="rounded-xl bg-cyan-400/10 px-3 py-2 text-sm text-cyan-200">{notice || 'Email verified. You can now sign in.'}</p>}
            <Button className="h-12 w-full gap-2 rounded-xl bg-[var(--runway)] font-bold text-[#082233] hover:bg-[var(--runway-hover)]" disabled={busy}>{busy ? 'Please wait…' : verifying ? 'Verify email' : signingUp ? 'Create account' : 'Sign in'} {!busy && <ArrowRight size={16} />}</Button>
          </form>
          {verifying ? <button type="button" className="mt-5 text-sm font-semibold text-[var(--runway)] hover:underline disabled:opacity-60" onClick={resend} disabled={busy}>Resend verification code</button> : <p className="mt-5 text-sm text-[var(--muted-ink)]">{signingUp ? 'Already have an account? ' : 'New to FSLS AI? '}<Link className="font-semibold text-[var(--runway)] hover:underline" to={signingUp ? '/auth/sign-in' : '/auth/sign-up'}>{signingUp ? 'Sign in' : 'Create an account'}</Link></p>}
        </section>
      </div>
    </main>
  );
}
