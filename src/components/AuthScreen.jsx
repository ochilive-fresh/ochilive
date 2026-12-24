import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import axios from 'axios';
import OchiLogo from './OchiLogo';
import TermsReader from './TermsReader';
import { persistSession } from '../utils/session';
import { API_ROOT } from '../config/api';
import { adaptiveTimeoutMs, withRetry } from '../api/retry';

const buildApiUrl = (path) => `${API_ROOT}${path}`;

const loginErrorMessage = (error) => {
  const status = error?.response?.status;
  const message = error?.response?.data?.message || error?.response?.data?.error || error?.message;
  if (status === 404) return 'The login endpoint could not be reached. Please make sure the backend server is running.';
  if (message && message !== 'Network Error') return message;
  return 'Unable to sign in right now. Please check that the backend is running and try again.';
};

const signupErrorMessage = (error) => {
  const status = error?.response?.status;
  const message = error?.response?.data?.message || error?.response?.data?.error || error?.message;
  if (status === 404) return 'The signup endpoint could not be reached. Please make sure the backend server is running.';
  if (status === 409) return 'That email or username is already in use.';
  if (message && message !== 'Network Error') return message;
  return 'Unable to create your account right now. Please check that the backend is running and try again.';
};

const getPasswordStrength = (password) => {
  const checks = [
    { label: '8+ characters', passed: password.length >= 8 },
    { label: 'lowercase', passed: /[a-z]/.test(password) },
    { label: 'uppercase', passed: /[A-Z]/.test(password) },
    { label: 'number', passed: /\d/.test(password) },
  ];
  const passedCount = checks.filter((item) => item.passed).length;
  const score = password ? Math.round((passedCount / checks.length) * 100) : 0;
  if (!password) return { score, label: 'At least 8 characters', barClass: 'bg-slate-700', textClass: 'text-slate-500' };
  if (score < 40) return { score, label: 'Add a few more character types', barClass: 'bg-[var(--ochi-accent)]', textClass: 'text-[var(--ochi-accent-light)]' };
  if (score < 80) return { score, label: 'Good', barClass: 'bg-amber-500', textClass: 'text-amber-300' };
  return { score, label: 'Strong', barClass: 'bg-emerald-500', textClass: 'text-emerald-300' };
};

const inputClass = 'h-[52px] w-full rounded-[14px] border border-white/10 bg-white/[0.04] px-4 text-[15px] text-white outline-none transition placeholder:text-slate-500 focus:border-[var(--ochi-accent)]/60 focus:bg-white/[0.06] focus:ring-2 focus:ring-[var(--ochi-accent)]/25';
const messageClass = (message) => `rounded-[14px] border px-4 py-3 text-center text-sm ${/success/i.test(message) ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' : 'border-rose-500/30 bg-rose-500/10 text-rose-300'}`;

function AuthScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const defaultMode = location.pathname === '/signup' ? 'signup' : 'signin';
  const queryMode = searchParams.get('mode');
  const mode = queryMode === 'signup' || queryMode === 'signin' ? queryMode : defaultMode;
  const isSignup = mode === 'signup';

  const [loginForm, setLoginForm] = useState({ identity: '', password: '' });
  const [signupForm, setSignupForm] = useState({ email: '', username: '', password: '' });
  const [loading, setLoading] = useState(false);
  const [loginMessage, setLoginMessage] = useState('');
  const [signupMessage, setSignupMessage] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [usernameStatus, setUsernameStatus] = useState({ state: 'idle', message: '', suggestions: [] });
  const [reader, setReader] = useState(null);
  const passwordStrength = getPasswordStrength(signupForm.password);

  const redirectAfterAuth = () => {
    const from = location.state?.from;
    return typeof from?.pathname === 'string' && from.pathname.startsWith('/') && !from.pathname.startsWith('//')
      ? `${from.pathname}${from.search || ''}${from.hash || ''}`
      : '/home';
  };

  const selectMode = (key) => {
    navigate(`${location.pathname}?mode=${key}`, { replace: true });
    setLoginMessage('');
    setSignupMessage('');
  };

  const handleGoogle = () => {
    window.location.assign(buildApiUrl('/auth/google/start'));
  };

  const handleLoginChange = (event) => {
    const { name, value } = event.target;
    setLoginForm((prev) => ({ ...prev, [name]: value }));
  };

  const handleSignupChange = (event) => {
    const { name, value } = event.target;
    setSignupForm((prev) => ({ ...prev, [name]: name === 'username' ? value.replace(/\s/g, '') : value }));
  };

  const handleLoginSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setLoginMessage('');
    try {
      const response = await withRetry(() => axios.post(buildApiUrl('/auth/login'), loginForm, { timeout: adaptiveTimeoutMs(15000) }));
      persistSession(response.data.token, response.data.user);
      setLoginMessage(response.data.message);
      navigate(redirectAfterAuth(), { replace: true });
    } catch (error) {
      setLoginMessage(loginErrorMessage(error));
      setLoading(false);
      window.setTimeout(() => setLoading(false), 600);
    }
  };

  const handleSignupSubmit = async (event) => {
    event.preventDefault();
    setLoading(true);
    setSignupMessage('');
    try {
      const response = await withRetry(() => axios.post(buildApiUrl('/auth/register'), signupForm, { timeout: adaptiveTimeoutMs(15000) }));
      persistSession(response.data.token, response.data.user);
      navigate(redirectAfterAuth(), { replace: true });
    } catch (error) {
      setSignupMessage(signupErrorMessage(error));
      setLoading(false);
      window.setTimeout(() => setLoading(false), 600);
    }
  };

  useEffect(() => {
    const username = signupForm.username.trim();
    if (!username) {
      setUsernameStatus({ state: 'idle', message: '', suggestions: [] });
      return undefined;
    }
    if (!/^[A-Za-z0-9_.]{3,24}$/.test(username)) {
      setUsernameStatus({ state: 'invalid', message: 'Use 3-24 letters, numbers, dots, or underscores.', suggestions: [] });
      return undefined;
    }
    const controller = new AbortController();
    setUsernameStatus({ state: 'checking', message: 'Checking availability...', suggestions: [] });
    const timer = window.setTimeout(async () => {
      try {
        const response = await withRetry(() => axios.get(buildApiUrl('/auth/username-availability'), {
          params: { username },
          signal: controller.signal,
          timeout: adaptiveTimeoutMs(15000),
        }), { retries: 2 });
        const data = response.data;
        setUsernameStatus({
          state: data.available ? 'available' : data.reason === 'reserved' ? 'reserved' : 'taken',
          message: data.available ? 'Username is available.' : data.reason === 'reserved' ? 'This username is reserved by Ochi Live.' : 'That username is already taken.',
          suggestions: data.suggestions || [],
        });
      } catch (error) {
        if (error.name !== 'CanceledError' && error.name !== 'AbortError') setUsernameStatus({ state: 'error', message: 'Availability check unavailable. You can still try to continue.', suggestions: [] });
      }
    }, 500);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [signupForm.username]);

  const passwordField = (autoComplete, required = true) => (
    <div className="relative">
      <input
        name="password"
        type={showPassword ? 'text' : 'password'}
        value={isSignup ? signupForm.password : loginForm.password}
        onChange={isSignup ? handleSignupChange : handleLoginChange}
        autoComplete={autoComplete}
        placeholder="Password"
        className={`${inputClass} pr-16`}
        required={required}
      />
      <button
        type="button"
        onClick={() => setShowPassword((prev) => !prev)}
        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md px-1 text-xs font-medium text-slate-400 transition hover:text-white"
      >
        {showPassword ? 'Hide' : 'Show'}
      </button>
    </div>
  );

  const googleButton = (
    <>
      <div className="my-5 flex items-center gap-3 text-xs text-slate-500">
        <div className="h-px flex-1 bg-white/[0.08]" />
        or
        <div className="h-px flex-1 bg-white/[0.08]" />
      </div>
      <button type="button" onClick={handleGoogle} className="flex h-[52px] w-full items-center justify-center gap-3 rounded-[14px] border border-white/10 bg-white/[0.03] px-4 text-[15px] font-medium text-slate-200 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white">
        <span aria-hidden="true" className="font-semibold">G</span>
        Continue with Google
      </button>
    </>
  );

  const termsFooter = (
    <>
      <p className="mt-6 text-center text-xs leading-5 text-slate-500">
        By continuing, you agree to Ochi&rsquo;s{' '}
        <button type="button" onClick={() => setReader('terms')} className="font-semibold text-[var(--ochi-accent-light)] transition hover:text-white">terms</button>
        {' '}and{' '}
        <button type="button" onClick={() => setReader('privacy')} className="font-semibold text-[var(--ochi-accent-light)] transition hover:text-white">privacy policy</button>
        .
      </p>
      <p className="mt-3 text-center text-xs leading-5 text-slate-500">
        <Link to="/about" className="font-semibold text-[var(--ochi-accent-light)] transition hover:text-white">About</Link>
        {' · '}
        <Link to="/contact" className="font-semibold text-[var(--ochi-accent-light)] transition hover:text-white">Contact</Link>
      </p>
    </>
  );

  if (reader) {
    return <TermsReader initialTab={reader} onBack={() => setReader(null)} />;
  }

  return (
    <div className="auth-screen min-h-[100svh] bg-[var(--ochi-bg)] text-[var(--ochi-text)]">
      <main className="mx-auto flex min-h-[100svh] w-full max-w-[440px] flex-col px-5 sm:px-6">
        <div className="my-auto w-full pb-[calc(2.5rem+env(safe-area-inset-bottom))] pt-[calc(var(--auth-top-gap)+env(safe-area-inset-top))]">
          <div className="flex justify-center">
            <OchiLogo size="lg" role="img" aria-label="Ochilive" />
          </div>

          <h1 className="mt-6 text-center text-[32px] font-extrabold leading-tight tracking-tight text-white">
            {isSignup ? 'Create your account' : 'Welcome back'}
          </h1>
          <p className="mt-2 text-center text-[16px] text-slate-400">
            {isSignup ? 'Join Ochi and share your funniest moments.' : 'Sign in to continue to Ochi.'}
          </p>

          <div className="mt-6 flex rounded-[14px] bg-white/[0.06] p-1" role="tablist" aria-label="Account type">
            {[
              { key: 'signup', label: 'Create account' },
              { key: 'signin', label: 'Sign in' },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={mode === tab.key}
                onClick={() => selectMode(tab.key)}
                className={`h-10 flex-1 rounded-[10px] text-center text-[15px] font-bold transition ${mode === tab.key ? 'bg-[var(--ochi-accent-strong)] text-[var(--ochi-on-accent)]' : 'text-slate-400 hover:text-white'}`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {isSignup ? (
            <form onSubmit={handleSignupSubmit} className="mt-6 space-y-4">
              <label className="block text-[15px] font-bold text-slate-200">
                Username
                <input
                  name="username"
                  type="text"
                  value={signupForm.username}
                  onChange={handleSignupChange}
                  autoComplete="username"
                  placeholder="Username"
                  pattern="[A-Za-z0-9_.]{3,24}"
                  className={`${inputClass} mt-2`}
                  required
                />
                {usernameStatus.message ? (
                  <span className={`mt-2 block text-xs font-medium ${usernameStatus.state === 'available' ? 'text-emerald-300' : usernameStatus.state === 'checking' ? 'text-slate-400' : 'text-[var(--ochi-accent-light)]'}`}>
                    {usernameStatus.message}
                  </span>
                ) : null}
                {usernameStatus.suggestions.length ? (
                  <span className="mt-2 flex flex-wrap gap-2">
                    {usernameStatus.suggestions.map((suggestion) => (
                      <button key={suggestion} type="button" onClick={() => setSignupForm((prev) => ({ ...prev, username: suggestion }))} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 transition hover:border-white/20 hover:text-white">
                        @{suggestion}
                      </button>
                    ))}
                  </span>
                ) : null}
              </label>

              <label className="block text-[15px] font-bold text-slate-200">
                Email address
                <input
                  name="email"
                  type="email"
                  value={signupForm.email}
                  onChange={handleSignupChange}
                  autoComplete="email"
                  placeholder="Email address (optional)"
                  className={`${inputClass} mt-2`}
                />
              </label>

              <label className="block text-[15px] font-bold text-slate-200">
                Password
                <span className="mt-2 block">{passwordField('new-password')}</span>
                <span className="mt-2.5 block space-y-1.5">
                  <span className="block h-1 overflow-hidden rounded-full bg-black/40">
                    <span className={`block h-full rounded-full transition-all duration-300 ${passwordStrength.barClass}`} style={{ width: `${passwordStrength.score}%` }} />
                  </span>
                  <span className={`block text-[11px] sm:text-xs ${passwordStrength.textClass}`}>{passwordStrength.label}</span>
                </span>
              </label>

              {signupMessage ? <p className={messageClass(signupMessage)}>{signupMessage}</p> : null}

              <button
                type="submit"
                disabled={loading}
                className="flex h-[52px] w-full items-center justify-center gap-2 rounded-[14px] bg-[var(--ochi-accent-strong)] px-5 text-[15px] font-bold text-[var(--ochi-on-accent)] transition hover:bg-[var(--ochi-accent-hover)]/90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? 'Creating account...' : <>Create account <span aria-hidden="true">→</span></>}
              </button>
              {googleButton}
            </form>
          ) : (
            <form onSubmit={handleLoginSubmit} className="mt-6 space-y-4">
              <label className="block text-[15px] font-bold text-slate-200">
                Email or username
                <input
                  name="identity"
                  type="text"
                  value={loginForm.identity}
                  onChange={handleLoginChange}
                  autoComplete="username"
                  placeholder="Email or username"
                  className={`${inputClass} mt-2`}
                  required
                />
              </label>

              <label className="block text-[15px] font-bold text-slate-200">
                Password
                <span className="mt-2 block">{passwordField('current-password')}</span>
              </label>

              <div className="flex items-center justify-between gap-3 text-sm text-slate-400">
                <label className="flex items-center gap-2">
                  <input type="checkbox" className="h-4 w-4 rounded border-slate-700 bg-slate-950 text-rose-500 focus:ring-rose-500/30" />
                  Remember me
                </label>
                <Link to="/forgot-password" className="text-[var(--ochi-accent-light)] transition hover:text-white">
                  Forgot password?
                </Link>
              </div>

              {loginMessage ? <p className={messageClass(loginMessage)}>{loginMessage}</p> : null}

              <button
                type="submit"
                disabled={loading}
                className="flex h-[52px] w-full items-center justify-center gap-2 rounded-[14px] bg-[var(--ochi-accent-strong)] px-5 text-[15px] font-bold text-[var(--ochi-on-accent)] transition hover:bg-[var(--ochi-accent-hover)]/90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {loading ? 'Signing in...' : <>Sign in <span aria-hidden="true">→</span></>}
              </button>
              {googleButton}
            </form>
          )}

          {termsFooter}
        </div>
      </main>
    </div>
  );
}

export default AuthScreen;
