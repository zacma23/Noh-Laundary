import React, { useState } from 'react';
import {
  ShieldCheck,
  Sparkles,
  Sun,
  Moon,
  Mail,
  Lock,
  User as UserIcon,
  AlertCircle,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  LogOut,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

const HERO_IMAGE = '/src/assets/images/laundry_studio_hero_1795496182407.jpg';

interface AuthScreenProps {
  initialMode?: 'login' | 'register';
  onBackToLanding?: () => void;
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  initialMode = 'login',
  onBackToLanding,
}) => {
  const {
    firebaseUser,
    userAccount,
    signInWithGoogle,
    signInWithEmail,
    registerWithEmail,
    signOut,
    theme,
    toggleTheme,
  } = useApp();

  const [authTab, setAuthTab] = useState<'google' | 'email'>('google');
  const [emailMode, setEmailMode] = useState<'login' | 'register'>(initialMode);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [infoMsg, setInfoMsg] = useState('');
  const [imgFailed, setImgFailed] = useState(false);

  const handleGoogle = async () => {
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google sign-in failed.';
      setErrorMsg(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    setInfoMsg('');
    setLoading(true);
    try {
      if (emailMode === 'register') {
        if (!fullName.trim()) {
          setErrorMsg('Please enter your full name.');
          setLoading(false);
          return;
        }
        await registerWithEmail(fullName.trim(), email.trim(), password);
        setInfoMsg(
          'Account created. Please check your inbox and verify your email address before signing in.'
        );
      } else {
        await signInWithEmail(email.trim(), password);
      }
    } catch (err: unknown) {
      const raw = err instanceof Error ? err.message : 'Authentication failed.';
      if (raw.includes('operation-not-allowed')) {
        setErrorMsg(
          'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method → Email/Password). Use Google Sign-In for immediate access.'
        );
      } else {
        setErrorMsg(raw);
      }
    } finally {
      setLoading(false);
    }
  };

  // Handle signed-in user waiting for email verification
  if (firebaseUser && !firebaseUser.emailVerified) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-5">
          <div className="w-11 h-11 rounded-lg bg-blue-50 dark:bg-blue-950/70 text-blue-600 dark:text-blue-400 flex items-center justify-center">
            <Mail className="w-5 h-5" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Verify your email address
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              We sent a verification link to{' '}
              <span className="font-medium text-slate-900 dark:text-slate-200">
                {firebaseUser.email}
              </span>
              . Verified accounts are required to access Noh Laundry records.
            </p>
          </div>
          <div className="flex items-center gap-3 pt-2">
            <button
              onClick={() => window.location.reload()}
              className="flex-1 px-4 py-2.5 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors cursor-pointer"
            >
              I Verified My Email
            </button>
            <button
              onClick={() => void signOut()}
              className="px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (userAccount && userAccount.status === 'suspended') {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 space-y-5">
          <div className="w-11 h-11 rounded-lg bg-rose-50 dark:bg-rose-950/70 text-rose-600 dark:text-rose-400 flex items-center justify-center">
            <AlertCircle className="w-5 h-5" />
          </div>
          <div className="space-y-2">
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
              Account Suspended
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Your access to Noh Laundry has been suspended by an administrator. Please contact your
              branch manager to restore your account.
            </p>
          </div>
          <button
            onClick={() => void signOut()}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-medium text-white bg-slate-900 dark:bg-slate-100 dark:text-slate-900 rounded-lg cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col lg:flex-row">
      {/* Left Architectural Visual Panel */}
      <div className="relative lg:w-7/12 min-h-[300px] lg:min-h-screen bg-slate-900 overflow-hidden flex flex-col justify-between p-8 lg:p-12">
        {!imgFailed ? (
          <img
            src={HERO_IMAGE}
            alt="Noh Laundry garment care studio"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-blue-900 via-slate-900 to-slate-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-900/65 to-slate-900/40" />

        <div className="relative z-10 flex items-center justify-between">
          <div className="flex items-center gap-2.5 text-white">
            <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-white" />
            </div>
            <span className="font-display font-bold text-lg tracking-tight">Noh Laundry</span>
          </div>
          <div className="flex items-center gap-2">
            {onBackToLanding && (
              <button
                type="button"
                onClick={onBackToLanding}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Back to Home
              </button>
            )}
            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        <div className="relative z-10 max-w-xl space-y-6 my-8 lg:my-0">
          <p className="text-xs font-medium tracking-wide text-blue-300">
            Noh Laundry · Multi-Branch Operations Platform
          </p>
          <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-bold text-white leading-tight [text-wrap:balance]">
            Centralized control across every Noh Laundry branch.
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-lg">
            Sign in to access your role-based portal — Super Admin, Branch Admin, Employee,
            Accountant, or Customer — with real-time payment receipt verification and automated
            pickup notifications.
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-4 border-t border-white/15">
            <div>
              <p className="text-xs text-slate-400">Super Admin</p>
              <p className="text-sm font-medium text-white mt-0.5">All Branches</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Branch Admin</p>
              <p className="text-sm font-medium text-white mt-0.5">Local Ops</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Employees</p>
              <p className="text-sm font-medium text-white mt-0.5">8-Stage Care</p>
            </div>
            <div>
              <p className="text-xs text-slate-400">Customers</p>
              <p className="text-sm font-medium text-white mt-0.5">Receipts &amp; Track</p>
            </div>
          </div>
        </div>

        <div className="relative z-10 text-xs text-slate-400 flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0" />
          <span>Multi-branch Firebase Authentication &amp; Firestore security rules active</span>
        </div>
      </div>

      {/* Right Sign-In Panel */}
      <div className="lg:w-5/12 flex items-center justify-center p-6 sm:p-10 lg:p-14 bg-white dark:bg-slate-950">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-2">
            <h2 className="font-display text-2xl font-bold text-slate-900 dark:text-slate-100">
              {emailMode === 'register' && authTab === 'email'
                ? 'Join Noh Laundry'
                : 'Sign in to Noh Laundry'}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Sign in with Google or email to enter your assigned Noh Laundry portal.
            </p>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setAuthTab('google');
                setErrorMsg('');
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                authTab === 'google'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Google Account
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab('email');
                setErrorMsg('');
              }}
              className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                authTab === 'email'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Email &amp; Password
            </button>
          </div>

          {errorMsg && (
            <div className="p-3.5 rounded-lg bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-800 flex items-start gap-2.5 text-sm text-rose-700 dark:text-rose-300">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div className="p-3.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800 flex items-start gap-2.5 text-sm text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{infoMsg}</span>
            </div>
          )}

          {authTab === 'google' ? (
            <div className="space-y-4">
              <button
                type="button"
                onClick={handleGoogle}
                disabled={loading}
                className="w-full flex items-center justify-center gap-3 px-4 py-3 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1H12v2.98h5.37c-.23 1.48-1.69 4.35-5.37 4.35-3.23 0-5.87-2.68-5.87-5.98s2.64-5.98 5.87-5.98c1.84 0 3.07.79 3.78 1.47l2.57-2.48C16.7 3.91 14.56 3 12 3 6.97 3 2.9 7.07 2.9 12.1S6.97 21.2 12 21.2c6.95 0 9.6-4.88 9.6-7.42 0-.5-.05-.88-.12-1.26l-.13-1.42Z"
                  />
                </svg>
                {loading ? 'Signing in...' : 'Continue with Google'}
                <ArrowRight className="w-4 h-4" />
              </button>

              <div className="p-4 rounded-lg bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 space-y-2 text-xs text-slate-600 dark:text-slate-400">
                <p className="font-semibold text-slate-800 dark:text-slate-200">
                  Role-based branch access
                </p>
                <p>
                  New customer registrations start in the Customer Portal where you select your
                  preferred Noh Laundry branch, submit orders, and upload payment receipts. The
                  Super Admin can assign Branch Admin, Employee, or Accountant roles.
                </p>
              </div>
            </div>
          ) : (
            <form onSubmit={handleEmailSubmit} className="space-y-4">
              {emailMode === 'register' && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Full Name
                  </label>
                  <div className="relative">
                    <UserIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      maxLength={120}
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Abebe Kebede"
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>
              )}

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    maxLength={200}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@nohlaundry.et"
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Minimum 6 characters"
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                {loading
                  ? 'Please wait...'
                  : emailMode === 'login'
                    ? 'Sign In with Email'
                    : 'Create Customer Account'}
              </button>

              <div className="text-center text-xs text-slate-600 dark:text-slate-400">
                {emailMode === 'login' ? (
                  <button
                    type="button"
                    onClick={() => setEmailMode('register')}
                    className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                  >
                    New customer? Create an email account
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setEmailMode('login')}
                    className="text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer"
                  >
                    Already have an account? Sign in
                  </button>
                )}
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
