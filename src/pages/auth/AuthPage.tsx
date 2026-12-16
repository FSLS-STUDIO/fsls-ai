import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, LockKeyhole, MailCheck } from 'lucide-react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Button } from '@/components/ui/button';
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

  const inputStyle = 'h-12 rounded-xl border-[#dbe2eb] bg-[#fafbfd] px-4 text-[#142443] focus-visible:ring-[#2459c4]';
  return (
    <main className="min-h-dvh bg-[#faf9f6] px-5 py-7 font-sans text-[#142443] sm:px-10">
      <Link to="/" className="inline-flex items-center gap-2 rounded-lg text-sm font-semibold text-[#2459c4] hover:underline"><ArrowLeft size={17} /> Back to chat</Link>
      <div className="mx-auto mt-10 grid max-w-[820px] overflow-hidden rounded-[28px] border border-[#dfe5ee] bg-white shadow-[0_18px_55px_rgba(30,54,88,.08)] md:mt-16 md:grid-cols-[0.8fr_1fr]">
        <div className="hidden flex-col justify-center border-r border-[#dfe5ee] bg-[#faf9f6] p-8 md:flex">
          <img src="/assets/hangar.png" alt="A propeller aircraft outside a hangar" className="w-full rounded-2xl mix-blend-multiply" />
          <p className="mt-4 text-center text-sm font-medium text-[#52627b]">Your next conversation is ready for takeoff.</p>
        </div>
        <section className="p-7 sm:p-10" aria-labelledby="account-title">
          <div className="mb-6 flex items-center gap-2.5 font-bold"><img src="/assets/fsls-mark.svg" alt="" className="size-9" /> FSLS AI</div>
          <div className="mb-3 inline-flex rounded-xl bg-[#eaf1ff] p-2.5 text-[#2459c4]">{verifying ? <MailCheck size={20} /> : <LockKeyhole size={20} />}</div>
          <h1 id="account-title" className="text-3xl font-bold tracking-tight">{verifying ? 'Verify your email' : signingUp ? 'Create your account' : 'Welcome back'}</h1>
          <p className="mt-2 break-words text-sm leading-6 text-[#52627b]">{verifying ? <>Enter the code sent to <strong>{email}</strong>.</> : 'Sign in to chat with FSLS AI and find your conversations on any device.'}</p>
          <form className="mt-6 space-y-4" onSubmit={submit}>
            {signingUp && <label className="block space-y-1.5 text-sm font-semibold"><span>Name</span><Input className={inputStyle} name="name" autoComplete="name" maxLength={100} required /></label>}
            {!verifying && <><label className="block space-y-1.5 text-sm font-semibold"><span>Email address</span><Input className={inputStyle} type="email" name="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label><label className="block space-y-1.5 text-sm font-semibold"><span>Password</span><Input className={inputStyle} type="password" name="password" autoComplete={signingUp ? 'new-password' : 'current-password'} minLength={signingUp ? 8 : undefined} maxLength={128} required /></label></>}
            {verifying && <label className="block space-y-1.5 text-sm font-semibold"><span>Verification code</span><Input className={inputStyle} name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>}
            {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-800">{error}</p>}
            {(notice || params.get('verified') === '1') && <p role="status" className="rounded-xl bg-blue-50 px-3 py-2 text-sm text-blue-900">{notice || 'Email verified. You can now sign in.'}</p>}
            <Button className="h-12 w-full gap-2 rounded-xl bg-[#2459c4] text-white hover:bg-[#19489f]" disabled={busy}>{busy ? 'Please wait…' : verifying ? 'Verify email' : signingUp ? 'Create account' : 'Sign in'} {!busy && <ArrowRight size={16} />}</Button>
          </form>
          {verifying ? <button type="button" className="mt-5 text-sm font-semibold text-[#2459c4] hover:underline disabled:opacity-60" onClick={resend} disabled={busy}>Resend verification code</button> : <p className="mt-5 text-sm text-[#52627b]">{signingUp ? 'Already have an account? ' : 'New to FSLS AI? '}<Link className="font-semibold text-[#2459c4] hover:underline" to={signingUp ? '/auth/sign-in' : '/auth/sign-up'}>{signingUp ? 'Sign in' : 'Create an account'}</Link></p>}
        </section>
      </div>
    </main>
  );
}
