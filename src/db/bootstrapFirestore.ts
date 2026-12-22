import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  SEED_MENU,
  SEED_ORDERS,
  SEED_RESTAURANTS,
  SEED_USERS,
} from '../data/seed';
import {
  db,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
} from '../lib/firebase';
import {
  appendAuditLocal,
  readLocalDb,
  resetLocalDb,
  writeLocalDb,
} from '../lib/store';
import type { UserProfile } from '../types';

export const BOOTSTRAP_GUARD_KEY = 'bootstrapped_v1';

export const GLOBAL_SETTINGS_DEFAULTS = {
  baseDeliveryFeeDZD: 200,
  perKmFeeDZD: 40,
  defaultCommissionRate: 0.1,
  enableDeliveryPin: true,
  maintenanceMode: false,
} as const;

export const REQUIRED_COLLECTIONS = [
  'users',
  'restaurants',
  'drivers',
  'orders',
  'settings',
  'audit_logs',
] as const;

export type CollectionName = (typeof REQUIRED_COLLECTIONS)[number];

export interface CollectionHealthItem {
  name: CollectionName;
  ready: boolean;
  count: number;
  source: 'firestore' | 'sandbox';
}

export interface BootstrapResult {
  ran: boolean;
  skippedReason?: 'not_admin' | 'already_bootstrapped' | 'sandbox_mode';
  source: 'firestore' | 'sandbox';
  timestamp: number;
}

/**
 * Automatic, idempotent Firestore schema bootstrapper for طلباتي (Talabati).
 * - Runs ONLY after authentication succeeds AND user is verified as Owner/Admin.
 * - Uses local `bootstrapped_v1` guard + `settings/global` existence check.
 * - Writes via `setDoc(..., { merge: true })` so existing data is never overwritten.
 */
export async function bootstrapFirestore(
  user: UserProfile | null,
  options?: { force?: boolean }
): Promise<BootstrapResult> {
  const force = Boolean(options?.force);

  // Strict gate: never run unless authenticated & verified as active admin/owner
  if (!user || user.role !== 'admin' || user.status !== 'active') {
    return {
      ran: false,
      skippedReason: 'not_admin',
      source: user?.authMode === 'firebase' ? 'firestore' : 'sandbox',
      timestamp: Date.now(),
    };
  }

  // Sandbox mode: ensure local settings & audit record exist without touching cloud
  if (user.authMode !== 'firebase' || !isFirebaseConfigured || !db) {
    const localState = readLocalDb();
    const alreadyLocal = localStorage.getItem(BOOTSTRAP_GUARD_KEY) === '1';
    if (alreadyLocal && !force) {
      return {
        ran: false,
        skippedReason: 'already_bootstrapped',
        source: 'sandbox',
        timestamp: Date.now(),
      };
    }

    const existsAudit = localState.auditLogs.some(
      (l) => l.action === 'SCHEMA_BOOTSTRAP' && l.target === 'settings/global'
    );
    if (!existsAudit) {
      appendAuditLocal(
        { uid: user.uid, displayName: user.displayName },
        'SCHEMA_BOOTSTRAP',
        'settings/global'
      );
    }
    try {
      localStorage.setItem(BOOTSTRAP_GUARD_KEY, '1');
    } catch {
      // ignore quota error
    }
    return {
      ran: true,
      skippedReason: 'sandbox_mode',
      source: 'sandbox',
      timestamp: Date.now(),
    };
  }

  // Live Firestore path: check local guard first to save Firestore read units
  if (!force) {
    try {
      if (localStorage.getItem(BOOTSTRAP_GUARD_KEY) === '1') {
        return {
          ran: false,
          skippedReason: 'already_bootstrapped',
          source: 'firestore',
          timestamp: Date.now(),
        };
      }
    } catch {
      // continue to remote check
    }
  }

  const globalRef = doc(db, 'settings', 'global');
  let globalExists = false;
  try {
    const snap = await getDoc(globalRef);
    globalExists = snap.exists();
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'settings/global');
  }

  if (globalExists && !force) {
    try {
      localStorage.setItem(BOOTSTRAP_GUARD_KEY, '1');
    } catch {
      // ignore
    }
    return {
      ran: false,
      skippedReason: 'already_bootstrapped',
      source: 'firestore',
      timestamp: Date.now(),
    };
  }

  const ownerUid = user.uid;
  const initLogId = `init_${ownerUid.slice(0, 24)}`;

  try {
    // 1. Global platform settings (merge: true preserves any existing edits)
    if (!globalExists || force) {
      await setDoc(
        globalRef,
        {
          ...GLOBAL_SETTINGS_DEFAULTS,
          ...(globalExists ? {} : { initializedAt: serverTimestamp() }),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }

    // 2. Owner profile document (merge: true preserves existing preferences)
    await setDoc(
      doc(db, 'users', ownerUid),
      {
        uid: ownerUid,
        role: 'admin',
        status: 'active',
        displayName: user.displayName || 'Talabati Owner',
        wilayaCode: user.wilayaCode || '16',
        locale: 'ar',
        ...(user.email ? { email: user.email } : {}),
        createdAt: serverTimestamp(),
      },
      { merge: true }
    );

    // 3. Idempotent bootstrap audit log
    await setDoc(
      doc(db, 'audit_logs', initLogId),
      {
        actorUid: ownerUid,
        action: 'SCHEMA_BOOTSTRAP',
        targetCollection: 'settings',
        targetId: 'global',
        createdAt: serverTimestamp(),
      },
      { merge: true }
    );

    try {
      localStorage.setItem(BOOTSTRAP_GUARD_KEY, '1');
    } catch {
      // ignore
    }

    return { ran: true, source: 'firestore', timestamp: Date.now() };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/global');
  }
}

/**
 * Checks readiness of all 6 required collections for the Super Admin Database Health card.
 * Uses free-tier efficient `getCountFromServer` in live Firestore mode.
 */
export async function checkDatabaseHealth(
  user: UserProfile
): Promise<CollectionHealthItem[]> {
  if (user.authMode !== 'firebase' || !isFirebaseConfigured || !db) {
    const state = readLocalDb();
    const driversCount = state.users.filter((u) => u.role === 'driver').length;
    return [
      { name: 'users', ready: state.users.length > 0, count: state.users.length, source: 'sandbox' },
      { name: 'restaurants', ready: state.restaurants.length > 0, count: state.restaurants.length, source: 'sandbox' },
      { name: 'drivers', ready: driversCount > 0, count: driversCount, source: 'sandbox' },
      { name: 'orders', ready: state.orders.length > 0, count: state.orders.length, source: 'sandbox' },
      { name: 'settings', ready: Boolean(state.settings), count: 1, source: 'sandbox' },
      { name: 'audit_logs', ready: state.auditLogs.length > 0, count: state.auditLogs.length, source: 'sandbox' },
    ];
  }

  const results: CollectionHealthItem[] = [];
  for (const name of REQUIRED_COLLECTIONS) {
    try {
      if (name === 'settings') {
        const snap = await getDoc(doc(db, 'settings', 'global'));
        results.push({
          name,
          ready: snap.exists(),
          count: snap.exists() ? 1 : 0,
          source: 'firestore',
        });
      } else {
        const countSnap = await getCountFromServer(collection(db, name));
        const count = countSnap.data().count;
        results.push({
          name,
          ready: count > 0,
          count,
          source: 'firestore',
        });
      }
    } catch {
      results.push({ name, ready: false, count: 0, source: 'firestore' });
    }
  }
  return results;
}

/**
 * Seeds starter sample documents into `restaurants`, `drivers`, and `orders`
 * ONLY when explicitly clicked by the Owner/Super Admin.
 */
export async function seedSampleReadyState(
  user: UserProfile
): Promise<{ ok: boolean; count: number }> {
  if (user.role !== 'admin' || user.status !== 'active') {
    return { ok: false, count: 0 };
  }

  // Always update local cache so preview stays immediately responsive
  const state = resetLocalDb();
  let written = state.restaurants.length + state.orders.length;

  if (user.authMode === 'firebase' && isFirebaseConfigured && db) {
    try {
      const sampleRestaurants = SEED_RESTAURANTS.slice(0, 3);
      for (const r of sampleRestaurants) {
        await setDoc(
          doc(db, 'restaurants', r.id),
          {
            ...r,
            isDemo: true,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
        const menuItems = SEED_MENU.filter((m) => m.restaurantId === r.id).slice(0, 2);
        for (const item of menuItems) {
          await setDoc(
            doc(db, 'restaurants', r.id, 'menu', item.id),
            {
              ...item,
              isDemo: true,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        }
      }

      const sampleDrivers = SEED_USERS.filter((u) => u.role === 'driver').slice(0, 2);
      for (const d of sampleDrivers) {
        await setDoc(
          doc(db, 'drivers', d.uid),
          {
            uid: d.uid,
            displayName: d.displayName,
            wilayaCode: d.wilayaCode,
            isAvailable: Boolean(d.isAvailable),
            hasTPE: Boolean(d.hasTPE),
            status: d.status,
            location: { lat: 36.7538, lng: 3.0588 },
            isDemo: true,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }

      const sampleOrders = SEED_ORDERS.slice(0, 2);
      for (const o of sampleOrders) {
        await setDoc(
          doc(db, 'orders', o.id),
          {
            ...o,
            isDemo: true,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }

      await setDoc(
        doc(db, 'audit_logs', `seed_${Date.now()}`),
        {
          actorUid: user.uid,
          action: 'SAMPLE_SEED',
          targetCollection: 'restaurants,drivers,orders',
          targetId: 'starter_pack',
          createdAt: serverTimestamp(),
        },
        { merge: true }
      );

      written = sampleRestaurants.length + sampleDrivers.length + sampleOrders.length;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'restaurants');
    }
  } else {
    appendAuditLocal(
      { uid: user.uid, displayName: user.displayName },
      'SAMPLE_SEED',
      'restaurants,drivers,orders'
    );
  }

  return { ok: true, count: written };
}

/**
 * 1-click Clear Demo Data button handler for the Super Admin tab.
 */
export async function clearDemoData(user: UserProfile): Promise<{ ok: boolean }> {
  if (user.role !== 'admin' || user.status !== 'active') {
    return { ok: false };
  }

  const state = readLocalDb();
  state.restaurants = [];
  state.menu = [];
  state.orders = [];
  state.users = state.users.filter((u) => u.uid === user.uid || u.role === 'admin');
  writeLocalDb(state);
  appendAuditLocal(
    { uid: user.uid, displayName: user.displayName },
    'CLEAR_DEMO_DATA',
    'restaurants,drivers,orders'
  );

  if (user.authMode === 'firebase' && isFirebaseConfigured && db) {
    try {
      for (const colName of ['orders', 'drivers', 'restaurants'] as const) {
        const snap = await getDocs(
          query(collection(db, colName), where('isDemo', '==', true), limit(50))
        );
        for (const d of snap.docs) {
          await deleteDoc(doc(db, colName, d.id));
        }
      }
      await setDoc(
        doc(db, 'audit_logs', `clear_${Date.now()}`),
        {
          actorUid: user.uid,
          action: 'CLEAR_DEMO_DATA',
          targetCollection: 'restaurants,drivers,orders',
          targetId: 'isDemo==true',
          createdAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, 'orders');
    }
  }

  return { ok: true };
}
