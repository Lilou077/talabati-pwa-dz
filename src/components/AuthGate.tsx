import {
  RecaptchaVerifier,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  type ConfirmationResult,
} from 'firebase/auth';
import { Clock, ShieldAlert, ShieldCheck, Smartphone } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { WILAYAS } from '../data/wilayas';
import { useI18n } from '../i18n/I18nContext';
import {
  auth,
  googleProvider,
  isFirebaseConfigured,
  OWNER_EMAIL_ALLOWLIST,
} from '../lib/firebase';
import {
  fetchFirebaseUserDoc,
  findLocalUserByPhone,
  readLocalDb,
  upsertLocalUser,
  writeLocalDb,
} from '../lib/store';
import type { Restaurant, UserProfile, UserRole } from '../types';
import { LanguageSwitcher } from './LanguageSwitcher';
import { PWAInstallButton } from './PWAInstallButton';
import { TalabatiPinIcon } from './TalabatiPinIcon';

const DEMO_OTP_CODE = '123456';

interface AuthGateProps {
  currentUser: UserProfile | null;
  onAuthenticated: (user: UserProfile) => void;
  onLogout: () => void;
}

export function AuthGate({
  currentUser,
  onAuthenticated,
  onLogout,
}: AuthGateProps) {
  const { t, locale } = useI18n();
  const [role, setRole] = useState<UserRole>('customer');
  const [demoMode, setDemoMode] = useState(true);
  const [phone, setPhone] = useState('0550 12 34 56');
  const [displayName, setDisplayName] = useState('');
  const [restaurantName, setRestaurantName] = useState('');
  const [wilayaCode, setWilayaCode] = useState('16');
  const [hasTPE, setHasTPE] = useState(true);
  const [otpStep, setOtpStep] = useState(false);
  const [otpInput, setOtpInput] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPassword, setOwnerPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const confirmRef = useRef<ConfirmationResult | null>(null);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);

  useEffect(() => {
    return () => {
      recaptchaRef.current?.clear();
      recaptchaRef.current = null;
    };
  }, []);

  // Blocked account hard screen
  if (currentUser?.status === 'blocked') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8F9FA] p-6">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-[#C81E2B]">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900">
            {t('auth.blockedTitle')}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {t('auth.blockedBody')}
          </p>
          <button
            type="button"
            onClick={onLogout}
            className="mt-6 min-h-[46px] w-full rounded-xl bg-slate-900 text-sm font-semibold text-white cursor-pointer"
          >
            {t('auth.logout')}
          </button>
        </div>
      </div>
    );
  }

  // Pending restaurant / driver approval-waiting screen
  if (currentUser?.status === 'pending') {
    const handleRefresh = async () => {
      const local = readLocalDb().users.find((u) => u.uid === currentUser.uid);
      if (local && local.status !== currentUser.status) {
        onAuthenticated(local);
        return;
      }
      if (currentUser.authMode === 'firebase') {
        const remote = await fetchFirebaseUserDoc(currentUser.uid);
        if (remote) onAuthenticated(remote);
      }
    };

    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-[#F8F9FA] p-6">
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-50 text-amber-700">
            <Clock className="h-7 w-7" />
          </div>
          <h1 className="mt-4 text-xl font-bold text-slate-900">
            {t('auth.pendingTitle')}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {t('auth.pendingBody')}
          </p>
          <p className="mt-3 text-xs text-slate-500">
            {t(`roles.${currentUser.role}`)} · {currentUser.displayName}
          </p>
          <div className="mt-6 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={handleRefresh}
              className="min-h-[46px] w-full rounded-xl bg-[#006E3A] text-sm font-semibold text-white cursor-pointer"
            >
              {t('auth.refreshStatus')}
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="min-h-[44px] w-full rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700 cursor-pointer"
            >
              {t('auth.logout')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  const normalizeDzPhone = (raw: string): string | null => {
    const digits = raw.replace(/\D/g, '');
    if (digits.startsWith('213') && digits.length === 12) return `+${digits}`;
    if (digits.startsWith('0') && digits.length === 10) return `+213${digits.slice(1)}`;
    if (digits.length === 9 && /^[567]/.test(digits)) return `+213${digits}`;
    return null;
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const normalized = normalizeDzPhone(phone);
    if (!normalized) {
      setError(t('auth.invalidPhone'));
      return;
    }

    if (demoMode) {
      setOtpStep(true);
      setOtpInput(DEMO_OTP_CODE);
      return;
    }

    if (!isFirebaseConfigured || !auth) {
      setError(t('auth.realOtpNotice'));
      return;
    }

    setBusy(true);
    try {
      if (!recaptchaRef.current) {
        recaptchaRef.current = new RecaptchaVerifier(auth, 'recaptcha-container', {
          size: 'invisible',
        });
      }
      const res = await signInWithPhoneNumber(auth, normalized, recaptchaRef.current);
      confirmRef.current = res;
      setOtpStep(true);
    } catch {
      setError(t('auth.realOtpNotice'));
    } finally {
      setBusy(false);
    }
  };

  const finalizePhoneUser = (uid: string, normalizedPhone: string, authMode: 'firebase' | 'sandbox') => {
    const existing = findLocalUserByPhone(normalizedPhone, role);
    if (existing) {
      onAuthenticated({ ...existing, locale, authMode });
      return;
    }

    const dbState = readLocalDb();
    const isPartner = role === 'restaurant' || role === 'driver';
    let restaurantId: string | undefined;

    if (role === 'restaurant') {
      // Seed demo login for primary Casbah Grill phone so testing is instant
      if (normalizedPhone === '+213550101010') {
        restaurantId = 'rest-casbah-grill';
      } else {
        restaurantId = `rest-${Date.now()}`;
        const newRest: Restaurant = {
          id: restaurantId,
          ownerUid: uid,
          nameAr: restaurantName.trim() || displayName.trim() || 'مطعم جديد',
          nameEn: restaurantName.trim() || displayName.trim() || 'New Restaurant',
          category: 'fastfood',
          wilayaCode,
          address: `Wilaya ${wilayaCode}`,
          location: { lat: 36.7538, lng: 3.0588 },
          isOpen: false,
          status: 'pending',
          rating: 5.0,
          ratingCount: 1,
          avgPrepMin: 20,
          commissionPct: dbState.settings.defaultCommissionPct,
          phone: normalizedPhone,
        };
        dbState.restaurants = [newRest, ...dbState.restaurants];
        writeLocalDb(dbState);
      }
    }

    const profile: UserProfile = {
      uid,
      role,
      status: isPartner && normalizedPhone !== '+213550101010' && normalizedPhone !== '+213660223344' ? 'pending' : 'active',
      displayName:
        displayName.trim() ||
        restaurantName.trim() ||
        (role === 'customer'
          ? 'زبون طلباتي'
          : role === 'driver'
            ? 'سائق طلباتي'
            : 'صاحب المطعم'),
      phone: normalizedPhone,
      wilayaCode,
      locale,
      hasTPE: role === 'driver' ? hasTPE : undefined,
      isAvailable: role === 'driver' ? true : undefined,
      restaurantId,
      authMode,
      createdAt: Date.now(),
    };

    const saved = upsertLocalUser(profile);
    onAuthenticated(saved);
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const normalized = normalizeDzPhone(phone);
    if (!normalized) {
      setError(t('auth.invalidPhone'));
      return;
    }

    if (demoMode) {
      if (otpInput.trim() !== DEMO_OTP_CODE) {
        setError(t('auth.invalidOtp'));
        return;
      }
      const existing = findLocalUserByPhone(normalized, role);
      const uid = existing?.uid || `sbx-${role}-${normalized.slice(-8)}`;
      finalizePhoneUser(uid, normalized, 'sandbox');
      return;
    }

    if (!confirmRef.current) {
      setError(t('auth.invalidOtp'));
      return;
    }

    setBusy(true);
    try {
      const cred = await confirmRef.current.confirm(otpInput.trim());
      finalizePhoneUser(cred.user.uid, normalized, 'firebase');
    } catch {
      setError(t('auth.invalidOtp'));
    } finally {
      setBusy(false);
    }
  };

  const handleGoogleOwner = async () => {
    setError('');
    if (!isFirebaseConfigured || !auth || !googleProvider) {
      setError(t('auth.errorGeneric'));
      return;
    }
    setBusy(true);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      const email = (cred.user.email || '').toLowerCase();
      if (!OWNER_EMAIL_ALLOWLIST.includes(email)) {
        setError(t('auth.notAuthorizedAdmin'));
        return;
      }
      const profile: UserProfile = {
        uid: cred.user.uid,
        role: 'admin',
        status: 'active',
        displayName: cred.user.displayName || 'Talabati Owner',
        email,
        wilayaCode: '16',
        locale,
        authMode: 'firebase',
        createdAt: Date.now(),
      };
      onAuthenticated(upsertLocalUser(profile));
    } catch {
      setError(t('auth.errorGeneric'));
    } finally {
      setBusy(false);
    }
  };

  const handleEmailOwner = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const normalizedEmail = ownerEmail.trim().toLowerCase();
    if (!OWNER_EMAIL_ALLOWLIST.includes(normalizedEmail)) {
      setError(t('auth.notAuthorizedAdmin'));
      return;
    }
    if (!isFirebaseConfigured || !auth) {
      setError(t('auth.errorGeneric'));
      return;
    }
    setBusy(true);
    try {
      const cred = await signInWithEmailAndPassword(auth, normalizedEmail, ownerPassword);
      const profile: UserProfile = {
        uid: cred.user.uid,
        role: 'admin',
        status: 'active',
        displayName: 'Talabati Owner',
        email: normalizedEmail,
        wilayaCode: '16',
        locale,
        authMode: 'firebase',
        createdAt: Date.now(),
      };
      onAuthenticated(upsertLocalUser(profile));
    } catch {
      setError(t('auth.errorGeneric'));
    } finally {
      setBusy(false);
    }
  };

  const handleQuickDemoAccount = (targetRole: UserRole) => {
    setError('');
    setRole(targetRole);
    setOtpStep(false);
    if (targetRole === 'customer') {
      setPhone('0550 12 34 56');
      setDisplayName(locale === 'ar' ? 'أمين بن علي' : 'Amine Benali');
    } else if (targetRole === 'restaurant') {
      setPhone('0550 10 10 10');
      setDisplayName(locale === 'ar' ? 'مشاوي القصبة' : 'Casbah Grill');
    } else if (targetRole === 'driver') {
      setPhone('0660 22 33 44');
      setDisplayName(locale === 'ar' ? 'كريم بن يحيى' : 'Karim Benyahia');
    }
  };

  const handleSandboxOwner = () => {
    const profile: UserProfile = {
      uid: 'owner-sandbox',
      role: 'admin',
      status: 'active',
      displayName: locale === 'ar' ? 'المالك (تجربة)' : 'Owner (Sandbox)',
      email: 'garnali8@gmail.com',
      wilayaCode: '16',
      locale,
      authMode: 'sandbox',
      createdAt: Date.now(),
    };
    onAuthenticated(upsertLocalUser(profile));
  };

  const roleTabs: UserRole[] = ['customer', 'restaurant', 'driver', 'admin'];

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex flex-col">
      {/* Minimal Top Language Bar — zero app content before auth */}
      <header className="flex items-center justify-between gap-4 px-5 py-4 pt-safe">
        <LanguageSwitcher />
        <PWAInstallButton />
      </header>

      <main className="flex flex-1 items-center justify-center px-4 pb-10">
        <div className="w-full max-w-md rounded-3xl border border-slate-200/80 bg-white p-6 sm:p-8 shadow-sm">
          {/* Glossy 3D Algerian food-delivery pin icon (zero text inside icon) */}
          <div className="flex flex-col items-center text-center">
            <TalabatiPinIcon size={96} />
            <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
              {t('appName')}
            </h1>
            <p className="mt-1 text-sm text-slate-600">{t('tagline')}</p>
          </div>

          {/* Role Selector */}
          <div
            className="mt-6 grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1"
            role="tablist"
          >
            {roleTabs.map((r) => {
              const active = role === r;
              return (
                <button
                  key={r}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => handleQuickDemoAccount(r)}
                  className={`min-h-[40px] rounded-lg px-1.5 text-xs font-semibold transition-colors whitespace-nowrap truncate cursor-pointer ${
                    active
                      ? 'bg-white text-[#006E3A] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t(`roles.${r}`)}
                </button>
              );
            })}
          </div>

          {role !== 'admin' ? (
            <div className="mt-5 space-y-4">
              {/* Demo / Sandbox OTP Toggle */}
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-slate-900">
                    {t('auth.demoToggle')}
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {demoMode ? t('auth.demoNotice') : t('auth.realOtpNotice')}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={demoMode}
                  onChange={(e) => {
                    setDemoMode(e.target.checked);
                    setOtpStep(false);
                    setError('');
                  }}
                  className="h-5 w-5 accent-[#006E3A]"
                />
              </label>

              {!otpStep ? (
                <form onSubmit={handleSendOtp} className="space-y-3.5">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t('auth.phoneLabel')}
                    </label>
                    <div className="flex items-center overflow-hidden rounded-xl border border-slate-300 bg-white focus-within:border-[#006E3A] focus-within:ring-2 focus-within:ring-[#006E3A]/15" dir="ltr">
                      <span className="border-r border-slate-200 bg-slate-50 px-3 py-3 text-sm font-semibold text-slate-700 tabular-nums">
                        +213
                      </span>
                      <input
                        type="tel"
                        inputMode="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder={t('auth.phonePlaceholder')}
                        className="min-h-[46px] w-full px-3 text-sm font-medium text-slate-900 outline-none tabular-nums"
                        required
                      />
                    </div>
                  </div>

                  {role === 'restaurant' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {t('auth.restaurantNameLabel')}
                      </label>
                      <input
                        type="text"
                        value={restaurantName}
                        onChange={(e) => setRestaurantName(e.target.value)}
                        placeholder={t('auth.restaurantNamePlaceholder')}
                        className="min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 text-sm outline-none focus:border-[#006E3A]"
                      />
                    </div>
                  )}

                  {role !== 'restaurant' && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        {t('auth.nameLabel')}
                      </label>
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder={t('auth.namePlaceholder')}
                        className="min-h-[46px] w-full rounded-xl border border-slate-300 px-3.5 text-sm outline-none focus:border-[#006E3A]"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t('auth.wilayaLabel')}
                    </label>
                    <select
                      value={wilayaCode}
                      onChange={(e) => setWilayaCode(e.target.value)}
                      className="min-h-[46px] w-full rounded-xl border border-slate-300 bg-white px-3 text-sm outline-none focus:border-[#006E3A]"
                    >
                      {WILAYAS.map((w) => (
                        <option key={w.code} value={w.code}>
                          {w.code} - {locale === 'ar' ? w.ar : w.latin}
                        </option>
                      ))}
                    </select>
                  </div>

                  {role === 'driver' && (
                    <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={hasTPE}
                        onChange={(e) => setHasTPE(e.target.checked)}
                        className="h-4 w-4 accent-[#006E3A]"
                      />
                      <span>{t('auth.hasTpeLabel')}</span>
                    </label>
                  )}

                  {error && (
                    <p className="text-xs font-medium text-[#C81E2B]">{error}</p>
                  )}

                  <button
                    type="submit"
                    disabled={busy}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#006E3A] text-sm font-semibold text-white hover:bg-[#00582E] transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    <Smartphone className="h-4 w-4" />
                    <span>{busy ? t('common.loading') : t('auth.sendOtp')}</span>
                  </button>
                </form>
              ) : (
                <form onSubmit={handleVerifyOtp} className="space-y-4">
                  <div className="text-center">
                    <div className="text-xs text-slate-500 tabular-nums" dir="ltr">
                      +213 {phone}
                    </div>
                    {demoMode && (
                      <div className="mt-1 text-xs font-semibold text-[#006E3A] tabular-nums">
                        {t('auth.otpHint')} <span className="font-mono">{DEMO_OTP_CODE}</span>
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      {t('auth.otpLabel')}
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpInput}
                      onChange={(e) => setOtpInput(e.target.value)}
                      className="min-h-[50px] w-full rounded-xl border border-slate-300 text-center font-mono text-xl font-semibold tracking-[0.35em] outline-none focus:border-[#006E3A]"
                      dir="ltr"
                      required
                    />
                  </div>
                  {error && (
                    <p className="text-xs font-medium text-[#C81E2B]">{error}</p>
                  )}
                  <button
                    type="submit"
                    disabled={busy}
                    className="min-h-[48px] w-full rounded-xl bg-[#006E3A] text-sm font-semibold text-white hover:bg-[#00582E] disabled:opacity-60 cursor-pointer"
                  >
                    {busy ? t('common.loading') : t('auth.verifyOtp')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setOtpStep(false);
                      setError('');
                    }}
                    className="w-full text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    {t('auth.changePhone')}
                  </button>
                </form>
              )}
              <div id="recaptcha-container" />
            </div>
          ) : (
            <div className="mt-5 space-y-4">
              <div className="flex items-center gap-2 text-xs text-slate-600">
                <ShieldCheck className="h-4 w-4 text-[#006E3A] shrink-0" />
                <span>{t('auth.ownerOnlyNote')}</span>
              </div>

              <button
                type="button"
                onClick={handleGoogleOwner}
                disabled={busy}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-900 hover:bg-slate-50 cursor-pointer"
              >
                <span>{t('auth.googleSignIn')}</span>
              </button>

              <form onSubmit={handleEmailOwner} className="space-y-3 border-t border-slate-100 pt-4">
                <input
                  type="email"
                  value={ownerEmail}
                  onChange={(e) => setOwnerEmail(e.target.value)}
                  placeholder={t('auth.emailPlaceholder')}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm outline-none focus:border-[#006E3A]"
                  dir="ltr"
                  required
                />
                <input
                  type="password"
                  value={ownerPassword}
                  onChange={(e) => setOwnerPassword(e.target.value)}
                  placeholder={t('auth.passwordPlaceholder')}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm outline-none focus:border-[#006E3A]"
                  dir="ltr"
                  required
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] w-full rounded-xl bg-slate-900 text-sm font-semibold text-white hover:bg-slate-800 cursor-pointer"
                >
                  {t('auth.signInEmail')}
                </button>
              </form>

              {demoMode && (
                <button
                  type="button"
                  onClick={handleSandboxOwner}
                  className="min-h-[44px] w-full rounded-xl bg-[#006E3A] text-sm font-semibold text-white hover:bg-[#00582E] cursor-pointer"
                >
                  {t('auth.demoAdminQuick')}
                </button>
              )}

              {error && (
                <p className="text-xs font-medium text-[#C81E2B]">{error}</p>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
