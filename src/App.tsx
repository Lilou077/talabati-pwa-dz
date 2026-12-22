import { LogOut } from 'lucide-react';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useState,
} from 'react';
import { onAuthStateChanged, signOut } from 'firebase/auth';
import { AuthGate } from './components/AuthGate';
import { LanguageSwitcher } from './components/LanguageSwitcher';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { TalabatiPinIcon } from './components/TalabatiPinIcon';
import { I18nProvider, useI18n } from './i18n/I18nContext';
import {
  auth,
  isFirebaseConfigured,
  testConnection,
} from './lib/firebase';
import {
  persistUserLocale,
  readLocalDb,
  subscribeLocalDb,
  subscribeScopedOrders,
  type LocalDbState,
} from './lib/store';
import type { Locale, UserProfile } from './types';

// Role-based code splitting (ultra-light initial login bundle)
const CustomerView = lazy(() =>
  import('./views/CustomerView').then((m) => ({ default: m.CustomerView }))
);
const RestaurantView = lazy(() =>
  import('./views/RestaurantView').then((m) => ({ default: m.RestaurantView }))
);
const DriverView = lazy(() =>
  import('./views/DriverView').then((m) => ({ default: m.DriverView }))
);
const AdminView = lazy(() =>
  import('./views/AdminView').then((m) => ({ default: m.AdminView }))
);

const SESSION_KEY = 'talabati_session_v1';

function AppShell({
  user,
  onUserChange,
}: {
  user: UserProfile | null;
  onUserChange: (u: UserProfile | null) => void;
}) {
  const { t } = useI18n();
  const [dbState, setDbState] = useState<LocalDbState | null>(null);
  const [liteMode, setLiteMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('talabati_lite_mode');
      if (saved === '1') return true;
      const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
      return Boolean(conn?.saveData);
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('lite-mode', liteMode);
    try {
      localStorage.setItem('talabati_lite_mode', liteMode ? '1' : '0');
    } catch {
      // ignore
    }
  }, [liteMode]);

  // HARD AUTH GATE: zero Firestore listeners, bootstrap writes, or connection checks before auth resolves
  useEffect(() => {
    if (!user || user.status !== 'active') {
      setDbState(null);
      return;
    }

    setDbState(readLocalDb());
    const unsubLocal = subscribeLocalDb(() => {
      setDbState(readLocalDb());
    });

    let unsubRemote: (() => void) | null = null;
    let cancelled = false;

    if (user.authMode === 'firebase' && isFirebaseConfigured) {
      testConnection().catch(() => {});
      subscribeScopedOrders(user, (remoteOrders) => {
        if (cancelled) return;
        setDbState((prev) =>
          prev ? { ...prev, orders: remoteOrders } : prev
        );
      })
        .then((u) => {
          if (cancelled) {
            u?.();
          } else {
            unsubRemote = u;
          }
        })
        .catch(() => {});
    }

    // Lazy-load schema bootstrapper ONLY for verified active Owner/Admin
    if (user.role === 'admin') {
      import('./db/bootstrapFirestore')
        .then((mod) => mod.bootstrapFirestore(user))
        .catch((err) => {
          console.warn('Schema bootstrap warning:', err);
        });
    }

    return () => {
      cancelled = true;
      unsubLocal();
      unsubRemote?.();
    };
  }, [user?.uid, user?.role, user?.status, user?.wilayaCode, user?.authMode]);

  const handleLogout = useCallback(async () => {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // ignore
    }
    if (isFirebaseConfigured && auth && user?.authMode === 'firebase') {
      await signOut(auth).catch(() => {});
    }
    onUserChange(null);
  }, [user?.authMode, onUserChange]);

  const handleAuthenticated = useCallback(
    (profile: UserProfile) => {
      try {
        localStorage.setItem(SESSION_KEY, JSON.stringify(profile));
      } catch {
        // ignore
      }
      onUserChange(profile);
    },
    [onUserChange]
  );

  // Sync account block/approve changes in real time while signed in
  const liveUser =
    user && dbState
      ? dbState.users.find((u) => u.uid === user.uid) || user
      : user;

  if (!liveUser || liveUser.status !== 'active') {
    return (
      <>
        <AuthGate
          currentUser={liveUser}
          onAuthenticated={handleAuthenticated}
          onLogout={handleLogout}
        />
        <OfflineIndicator />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8F9FA]">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-md pt-safe">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-4">
          <div className="flex items-center gap-2 min-w-0">
            <TalabatiPinIcon size={32} className="shrink-0" />
            <span className="text-base font-bold text-slate-900 whitespace-nowrap shrink-0">
              {t('appName')}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <LanguageSwitcher />
            <PWAInstallButton />
            {liveUser.role !== 'customer' && (
              <button
                type="button"
                onClick={handleLogout}
                className="flex min-h-[38px] min-w-[38px] items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
                title={t('auth.logout')}
                aria-label={t('auth.logout')}
              >
                <LogOut className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </header>

      <Suspense
        fallback={
          <div className="flex min-h-[60vh] items-center justify-center text-sm font-medium text-slate-500">
            {t('common.loading')}
          </div>
        }
      >
        {dbState && liveUser.role === 'customer' && (
          <CustomerView
            user={liveUser}
            db={dbState}
            onLogout={handleLogout}
            liteMode={liteMode}
            onToggleLiteMode={() => setLiteMode((v) => !v)}
          />
        )}
        {dbState && liveUser.role === 'restaurant' && (
          <RestaurantView user={liveUser} db={dbState} />
        )}
        {dbState && liveUser.role === 'driver' && (
          <DriverView user={liveUser} db={dbState} />
        )}
        {dbState && liveUser.role === 'admin' && (
          <AdminView user={liveUser} db={dbState} />
        )}
      </Suspense>

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState<UserProfile | null>(() => {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as UserProfile;
        if (parsed && typeof parsed.uid === 'string' && typeof parsed.role === 'string') {
          return parsed;
        }
      }
    } catch {
      // ignore corrupted session JSON
    }
    return null;
  });

  // Safe auth readiness listener — zero Firestore reads before login
  useEffect(() => {
    if (!isFirebaseConfigured || !auth) return;
    try {
      const unsub = onAuthStateChanged(
        auth,
        () => {},
        () => {}
      );
      return unsub;
    } catch {
      return undefined;
    }
  }, []);

  const handleLocaleChange = useCallback(
    (next: Locale) => {
      if (user) {
        persistUserLocale(user, next).catch(() => {});
      }
    },
    [user]
  );

  return (
    <I18nProvider onLocaleChange={handleLocaleChange}>
      <AppShell user={user} onUserChange={setUser} />
    </I18nProvider>
  );
}
