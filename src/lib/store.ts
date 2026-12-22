import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  SEED_AUDIT,
  SEED_MENU,
  SEED_ORDERS,
  SEED_RESTAURANTS,
  SEED_SETTINGS,
  SEED_USERS,
} from '../data/seed';
import { cacheGet, cacheSet } from './cache';
import {
  db,
  handleFirestoreError,
  isFirebaseConfigured,
  OperationType,
} from './firebase';
import type {
  AccountStatus,
  AuditLog,
  LatLng,
  MenuItem,
  Order,
  OrderStatus,
  PaymentStatus,
  PlatformSettings,
  Restaurant,
  UserProfile,
} from '../types';

export interface LocalDbState {
  restaurants: Restaurant[];
  menu: MenuItem[];
  orders: Order[];
  users: UserProfile[];
  settings: PlatformSettings;
  auditLogs: AuditLog[];
}

const DB_KEY = 'talabati_sandbox_db_v1';
const CACHE_TTL = 1000 * 60 * 30;
const listeners = new Set<() => void>();

function notifyLocal() {
  listeners.forEach((fn) => fn());
}

export function subscribeLocalDb(fn: () => void): () => void {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (e.key === DB_KEY) fn();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('storage', onStorage);
  };
}

function defaultState(): LocalDbState {
  return {
    restaurants: SEED_RESTAURANTS,
    menu: SEED_MENU,
    orders: SEED_ORDERS,
    users: SEED_USERS,
    settings: SEED_SETTINGS,
    auditLogs: SEED_AUDIT,
  };
}

export function readLocalDb(): LocalDbState {
  try {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) return JSON.parse(raw) as LocalDbState;
  } catch {
    // fallback to defaults
  }
  const initial = defaultState();
  writeLocalDb(initial);
  return initial;
}

export function writeLocalDb(next: LocalDbState): void {
  try {
    localStorage.setItem(DB_KEY, JSON.stringify(next));
    cacheSet('restaurants', next.restaurants, CACHE_TTL);
    cacheSet('menu', next.menu, CACHE_TTL);
  } catch {
    // ignore storage quota
  }
  notifyLocal();
}

export function resetLocalDb(): LocalDbState {
  const fresh = defaultState();
  writeLocalDb(fresh);
  return fresh;
}

export function exportLocalDbJson(): string {
  return JSON.stringify(readLocalDb(), null, 2);
}

export function appendAuditLocal(
  actor: Pick<UserProfile, 'uid' | 'displayName'>,
  action: string,
  target: string
) {
  const state = readLocalDb();
  const entry: AuditLog = {
    id: `log-${Date.now()}`,
    actorUid: actor.uid,
    actorName: actor.displayName,
    action,
    target,
    createdAt: Date.now(),
  };
  state.auditLogs = [entry, ...state.auditLogs].slice(0, 80);
  writeLocalDb(state);
}

// --- Firestore-ready helpers with clean sandbox fallback ---

export async function persistUserLocale(user: UserProfile, locale: UserProfile['locale']) {
  const state = readLocalDb();
  const idx = state.users.findIndex((u) => u.uid === user.uid);
  if (idx >= 0) {
    state.users[idx] = { ...state.users[idx], locale };
    writeLocalDb(state);
  }
  if (user.authMode === 'firebase' && isFirebaseConfigured && db) {
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        locale,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // ignore if user doc is not yet created
    }
  }
}

export function upsertLocalUser(profile: UserProfile): UserProfile {
  const state = readLocalDb();
  const idx = state.users.findIndex((u) => u.uid === profile.uid);
  if (idx >= 0) {
    const merged = { ...state.users[idx], ...profile };
    state.users[idx] = merged;
    writeLocalDb(state);
    return merged;
  }
  state.users = [profile, ...state.users];
  writeLocalDb(state);
  return profile;
}

export function findLocalUserByPhone(phone: string, role?: UserProfile['role']): UserProfile | null {
  const state = readLocalDb();
  const clean = phone.replace(/\s+/g, '');
  return (
    state.users.find(
      (u) => (u.phone || '').replace(/\s+/g, '') === clean && (!role || u.role === role)
    ) || null
  );
}

export function getCachedRestaurants(): Restaurant[] {
  const { data } = cacheGet<Restaurant[]>('restaurants');
  if (data && data.length > 0) return data;
  return readLocalDb().restaurants;
}

export async function createOrder(
  order: Omit<Order, 'id' | 'createdAt' | 'updatedAt' | 'qrPayload'>,
  user: UserProfile
): Promise<Order> {
  const id = `TLB-${Math.floor(1050 + Math.random() * 8900)}`;
  const now = Date.now();
  const fullOrder: Order = {
    ...order,
    id,
    qrPayload: `TALABATI|${id}|${Math.round(order.totalDzd)}|DZD`,
    createdAt: now,
    updatedAt: now,
  };

  const state = readLocalDb();
  state.orders = [fullOrder, ...state.orders];
  writeLocalDb(state);

  if (user.authMode === 'firebase' && isFirebaseConfigured && db) {
    try {
      await setDoc(doc(db, 'orders', id), {
        ...fullOrder,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `orders/${id}`);
    }
  }
  return fullOrder;
}

export async function updateOrderStatus(
  orderId: string,
  status: OrderStatus,
  user: UserProfile,
  extra?: Partial<Order>
): Promise<void> {
  const state = readLocalDb();
  state.orders = state.orders.map((o) =>
    o.id === orderId ? { ...o, ...extra, status, updatedAt: Date.now() } : o
  );
  writeLocalDb(state);

  if (user.authMode === 'firebase' && isFirebaseConfigured && db) {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        ...extra,
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
    }
  }
}

export async function updateOrderPayment(
  orderId: string,
  paymentStatus: PaymentStatus,
  user: UserProfile,
  tpeReceiptRef?: string
): Promise<void> {
  const extra: Partial<Order> = {
    paymentStatus,
    ...(tpeReceiptRef ? { tpeReceiptRef } : {}),
  };
  const state = readLocalDb();
  state.orders = state.orders.map((o) =>
    o.id === orderId ? { ...o, ...extra, updatedAt: Date.now() } : o
  );
  writeLocalDb(state);

  if (user.authMode === 'firebase' && isFirebaseConfigured && db) {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        ...extra,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
    }
  }
}

/**
 * Atomic Driver Order Claim — uses Firestore runTransaction in live mode
 * and guarded check-and-set in sandbox mode to prevent double-accept races.
 */
export async function claimOrderAtomic(
  orderId: string,
  driver: UserProfile
): Promise<{ ok: boolean; reason?: 'already_claimed' | 'not_found' }> {
  if (driver.authMode === 'firebase' && isFirebaseConfigured && db) {
    try {
      const ref = doc(db, 'orders', orderId);
      const claimed = await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return 'not_found' as const;
        const data = snap.data() as Order;
        if (data.driverId && data.driverId !== driver.uid) {
          return 'already_claimed' as const;
        }
        tx.update(ref, {
          driverId: driver.uid,
          driverName: driver.displayName,
          driverHasTPE: Boolean(driver.hasTPE),
          updatedAt: serverTimestamp(),
        });
        return 'ok' as const;
      });
      if (claimed !== 'ok') return { ok: false, reason: claimed };
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
    }
  }

  const state = readLocalDb();
  const target = state.orders.find((o) => o.id === orderId);
  if (!target) return { ok: false, reason: 'not_found' };
  if (target.driverId && target.driverId !== driver.uid) {
    return { ok: false, reason: 'already_claimed' };
  }
  state.orders = state.orders.map((o) =>
    o.id === orderId
      ? {
          ...o,
          driverId: driver.uid,
          driverName: driver.displayName,
          driverHasTPE: Boolean(driver.hasTPE),
          updatedAt: Date.now(),
        }
      : o
  );
  writeLocalDb(state);
  return { ok: true };
}

export async function updateDriverOrderLocation(
  orderId: string,
  location: LatLng,
  user: UserProfile
): Promise<void> {
  const now = Date.now();
  const state = readLocalDb();
  state.orders = state.orders.map((o) =>
    o.id === orderId
      ? { ...o, driverLocation: location, driverLastUpdate: now, updatedAt: now }
      : o
  );
  writeLocalDb(state);

  if (user.authMode === 'firebase' && isFirebaseConfigured && db) {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        driverLocation: location,
        driverLastUpdate: now,
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Non-fatal transient GPS write error
    }
  }
}

export async function submitOrderRating(
  orderId: string,
  restaurantId: string,
  rating: number,
  comment: string,
  user: UserProfile
): Promise<void> {
  const state = readLocalDb();
  state.orders = state.orders.map((o) =>
    o.id === orderId
      ? { ...o, rating, ratingComment: comment.trim(), updatedAt: Date.now() }
      : o
  );
  state.restaurants = state.restaurants.map((r) => {
    if (r.id !== restaurantId) return r;
    const totalScore = r.rating * r.ratingCount + rating;
    const ratingCount = r.ratingCount + 1;
    return { ...r, rating: Number((totalScore / ratingCount).toFixed(1)), ratingCount };
  });
  writeLocalDb(state);

  if (user.authMode === 'firebase' && isFirebaseConfigured && db) {
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        rating,
        ratingComment: comment.trim(),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `orders/${orderId}`);
    }
  }
}

// --- Restaurant Management ---

export function toggleRestaurantOpen(restaurantId: string, isOpen: boolean) {
  const state = readLocalDb();
  state.restaurants = state.restaurants.map((r) =>
    r.id === restaurantId ? { ...r, isOpen } : r
  );
  writeLocalDb(state);
}

export function saveMenuItem(item: MenuItem) {
  const state = readLocalDb();
  const idx = state.menu.findIndex((m) => m.id === item.id);
  if (idx >= 0) {
    state.menu[idx] = item;
  } else {
    state.menu = [item, ...state.menu];
  }
  writeLocalDb(state);
}

export function deleteMenuItem(itemId: string) {
  const state = readLocalDb();
  state.menu = state.menu.filter((m) => m.id !== itemId);
  writeLocalDb(state);
}

export function toggleDriverAvailability(uid: string, isAvailable: boolean) {
  const state = readLocalDb();
  state.users = state.users.map((u) => (u.uid === uid ? { ...u, isAvailable } : u));
  writeLocalDb(state);
}

// --- Super Admin Operations ---

export function setAccountStatus(
  targetUid: string,
  status: AccountStatus,
  actor: UserProfile
) {
  const state = readLocalDb();
  const user = state.users.find((u) => u.uid === targetUid);
  state.users = state.users.map((u) => (u.uid === targetUid ? { ...u, status } : u));
  if (user?.restaurantId) {
    state.restaurants = state.restaurants.map((r) =>
      r.id === user.restaurantId
        ? { ...r, status, isOpen: status === 'active' ? r.isOpen : false }
        : r
    );
  }
  writeLocalDb(state);
  appendAuditLocal(actor, `set_status_${status}`, user?.displayName || targetUid);
}

export function setRestaurantStatus(
  restaurantId: string,
  status: AccountStatus,
  actor: UserProfile
) {
  const state = readLocalDb();
  const rest = state.restaurants.find((r) => r.id === restaurantId);
  state.restaurants = state.restaurants.map((r) =>
    r.id === restaurantId
      ? { ...r, status, isOpen: status === 'active' ? r.isOpen : false }
      : r
  );
  if (rest) {
    state.users = state.users.map((u) =>
      u.uid === rest.ownerUid || u.restaurantId === restaurantId ? { ...u, status } : u
    );
  }
  writeLocalDb(state);
  appendAuditLocal(actor, `restaurant_${status}`, rest?.nameEn || restaurantId);
}

export function updatePlatformSettings(
  next: Partial<PlatformSettings>,
  actor: UserProfile
) {
  const state = readLocalDb();
  state.settings = { ...state.settings, ...next, updatedAt: Date.now() };
  writeLocalDb(state);
  appendAuditLocal(
    actor,
    'update_settings',
    `Fee ${state.settings.globalDeliveryFeeDzd} DZD · Commission ${state.settings.defaultCommissionPct}%`
  );
}

export function updateRestaurantCommission(
  restaurantId: string,
  commissionPct: number,
  actor: UserProfile
) {
  const state = readLocalDb();
  const rest = state.restaurants.find((r) => r.id === restaurantId);
  state.restaurants = state.restaurants.map((r) =>
    r.id === restaurantId ? { ...r, commissionPct } : r
  );
  writeLocalDb(state);
  appendAuditLocal(
    actor,
    'update_commission',
    `${rest?.nameEn || restaurantId}: ${commissionPct}%`
  );
}

export async function fetchFirebaseUserDoc(uid: string): Promise<UserProfile | null> {
  if (!isFirebaseConfigured || !db) return null;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return snap.data() as UserProfile;
  } catch {
    return null;
  }
}

export async function subscribeScopedOrders(
  user: UserProfile,
  onOrders: (orders: Order[]) => void
): Promise<Unsubscribe | null> {
  if (user.authMode !== 'firebase' || !isFirebaseConfigured || !db) return null;
  try {
    const col = collection(db, 'orders');
    let q;
    if (user.role === 'customer') {
      q = query(col, where('customerId', '==', user.uid), limit(30));
    } else if (user.role === 'restaurant' && user.restaurantId) {
      q = query(col, where('restaurantId', '==', user.restaurantId), limit(40));
    } else if (user.role === 'driver') {
      q = query(col, where('wilayaCode', '==', user.wilayaCode), limit(30));
    } else if (user.role === 'admin') {
      q = query(col, limit(50));
    } else {
      return null;
    }

    const unsub = onSnapshot(
      q,
      (snap) => {
        if (!snap.empty) {
          const rows = snap.docs.map((d) => ({ ...(d.data() as Order), id: d.id }));
          onOrders(rows);
        }
      },
      (err) => {
        console.warn('Firestore orders listener fallback:', err.message);
      }
    );
    return unsub;
  } catch {
    return null;
  }
}

export async function fetchRestaurantsOnce(): Promise<Restaurant[]> {
  if (!isFirebaseConfigured || !db) return readLocalDb().restaurants;
  try {
    const snap = await getDocs(query(collection(db, 'restaurants'), limit(40)));
    if (!snap.empty) {
      const rows = snap.docs.map((d) => ({ ...(d.data() as Restaurant), id: d.id }));
      cacheSet('restaurants', rows, CACHE_TTL);
      return rows;
    }
  } catch {
    // serve local cache
  }
  return readLocalDb().restaurants;
}
