import {
  Banknote,
  Clock,
  CreditCard,
  MapPin,
  Minus,
  Plus,
  QrCode,
  RotateCcw,
  Search,
  ShoppingBag,
  Star,
  Store,
  Trash2,
  User,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { QRPaymentPanel } from '../components/QRPaymentPanel';
import { WilayaMap } from '../components/WilayaMap';
import { getWilayaByCode, WILAYAS } from '../data/wilayas';
import { useI18n } from '../i18n/I18nContext';
import {
  createOrder,
  submitOrderRating,
  updateOrderPayment,
  type LocalDbState,
} from '../lib/store';
import type {
  CartItem,
  DishCategory,
  LatLng,
  MenuItem,
  Order,
  OrderStatus,
  PaymentMethod,
  Restaurant,
  UserProfile,
} from '../types';

type Tab = 'home' | 'track' | 'orders' | 'profile';
const ORDER_STEPS: OrderStatus[] = [
  'placed',
  'confirmed',
  'preparing',
  'ready',
  'picked_up',
  'delivered',
];
const CATEGORIES: ('all' | DishCategory)[] = [
  'all',
  'grills',
  'fastfood',
  'traditional',
  'pizza',
  'shawarma',
];

function FoodImage({ src, alt, className = '' }: { src?: string; alt: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <div className={`flex items-center justify-center bg-gradient-to-br from-slate-100 to-emerald-50 text-[#006E3A]/60 ${className}`}>
        <Store className="h-7 w-7" />
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover ${className}`}
    />
  );
}

export function CustomerView({
  user,
  db,
  onLogout,
  liteMode,
  onToggleLiteMode,
}: {
  user: UserProfile;
  db: LocalDbState;
  onLogout: () => void;
  liteMode: boolean;
  onToggleLiteMode: () => void;
}) {
  const { t, locale, formatMoney } = useI18n();
  const [tab, setTab] = useState<Tab>('home');
  const [wilayaCode, setWilayaCode] = useState(user.wilayaCode || '16');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | DishCategory>('all');
  const [openOnly, setOpenOnly] = useState(false);
  const [selectedRest, setSelectedRest] = useState<Restaurant | null>(null);
  const [cart, setCart] = useState<CartItem[]>([]);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

  // Checkout fields
  const wilaya = getWilayaByCode(wilayaCode);
  const [dropPin, setDropPin] = useState<LatLng>({ lat: wilaya.lat + 0.008, lng: wilaya.lng + 0.006 });
  const [landmarkNotes, setLandmarkNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cash');
  const [changeFor, setChangeFor] = useState('');
  const [requirePin, setRequirePin] = useState(true);
  const [toast, setToast] = useState('');
  const [ratingTarget, setRatingTarget] = useState<Order | null>(null);
  const [ratingStars, setRatingStars] = useState(5);
  const [ratingComment, setRatingComment] = useState('');

  useEffect(() => {
    setDropPin({ lat: wilaya.lat + 0.008, lng: wilaya.lng + 0.006 });
  }, [wilaya.code]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(''), 2800);
    return () => window.clearTimeout(id);
  }, [toast]);

  const restaurants = useMemo(() => {
    return db.restaurants.filter((r) => {
      if (r.status !== 'active') return false;
      if (r.wilayaCode !== wilayaCode && wilayaCode !== 'all') return false;
      if (openOnly && !r.isOpen) return false;
      if (category !== 'all' && r.category !== category) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const nameMatch =
          r.nameAr.toLowerCase().includes(q) || r.nameEn.toLowerCase().includes(q);
        const dishMatch = db.menu.some(
          (m) =>
            m.restaurantId === r.id &&
            (m.nameAr.toLowerCase().includes(q) || m.nameEn.toLowerCase().includes(q))
        );
        if (!nameMatch && !dishMatch) return false;
      }
      return true;
    });
  }, [db.restaurants, db.menu, wilayaCode, openOnly, category, query]);

  const myOrders = useMemo(
    () =>
      db.orders
        .filter((o) => o.customerId === user.uid || o.customerId === 'demo-customer-seed')
        .sort((a, b) => b.createdAt - a.createdAt),
    [db.orders, user.uid]
  );

  const activeOrder = useMemo(
    () => myOrders.find((o) => !['delivered', 'cancelled'].includes(o.status)) || null,
    [myOrders]
  );

  const cartCount = cart.reduce((sum, c) => sum + c.qty, 0);
  const subtotal = cart.reduce((sum, c) => sum + c.item.priceDzd * c.qty, 0);
  const deliveryFee = cart.length > 0 ? db.settings.globalDeliveryFeeDzd : 0;
  const total = subtotal + deliveryFee;

  const addToCart = (item: MenuItem, restaurant: Restaurant) => {
    setCart((prev) => {
      const filtered =
        prev.length > 0 && prev[0].restaurant.id !== restaurant.id ? [] : prev;
      const idx = filtered.findIndex((c) => c.item.id === item.id);
      if (idx >= 0) {
        const copy = [...filtered];
        copy[idx] = { ...copy[idx], qty: copy[idx].qty + 1 };
        return copy;
      }
      return [...filtered, { item, restaurant, qty: 1 }];
    });
  };

  const updateCartQty = (menuItemId: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((c) => (c.item.id === menuItemId ? { ...c, qty: c.qty + delta } : c))
        .filter((c) => c.qty > 0)
    );
  };

  const handlePlaceOrder = async () => {
    if (cart.length === 0) return;
    const rest = cart[0].restaurant;
    const pin = requirePin
      ? String(Math.floor(1000 + Math.random() * 9000))
      : undefined;

    await createOrder(
      {
        customerId: user.uid,
        customerName: user.displayName,
        customerPhone: user.phone || '+213550000000',
        restaurantId: rest.id,
        restaurantNameAr: rest.nameAr,
        restaurantNameEn: rest.nameEn,
        restaurantLocation: rest.location,
        customerLocation: dropPin,
        landmarkNotes: landmarkNotes.trim(),
        wilayaCode: rest.wilayaCode,
        items: cart.map((c) => ({
          menuItemId: c.item.id,
          nameAr: c.item.nameAr,
          nameEn: c.item.nameEn,
          priceDzd: c.item.priceDzd,
          qty: c.qty,
        })),
        subtotalDzd: subtotal,
        deliveryFeeDzd: deliveryFee,
        commissionPct: rest.commissionPct,
        totalDzd: total,
        status: 'placed',
        prepTimeMin: rest.avgPrepMin,
        paymentMethod,
        paymentStatus: paymentMethod === 'cash' ? 'unpaid' : 'pending_verification',
        changeForDzd: paymentMethod === 'cash' && changeFor ? Number(changeFor) : undefined,
        deliveryPin: pin,
      },
      user
    );

    setCart([]);
    setCheckoutOpen(false);
    setSelectedRest(null);
    setLandmarkNotes('');
    setChangeFor('');
    setTab('track');
    setToast(t('customer.orderPlacedSuccess'));
  };

  const handleReorder = (order: Order) => {
    const rest = db.restaurants.find((r) => r.id === order.restaurantId);
    if (!rest) return;
    const items: CartItem[] = [];
    for (const oi of order.items) {
      const m = db.menu.find((x) => x.id === oi.menuItemId);
      if (m && m.available) items.push({ item: m, restaurant: rest, qty: oi.qty });
    }
    if (items.length > 0) {
      setCart(items);
      setCheckoutOpen(true);
    }
  };

  const handleSubmitRating = async () => {
    if (!ratingTarget) return;
    await submitOrderRating(
      ratingTarget.id,
      ratingTarget.restaurantId,
      ratingStars,
      ratingComment,
      user
    );
    setRatingTarget(null);
    setRatingComment('');
  };

  const navItems: { id: Tab; label: string; Icon: typeof Store }[] = [
    { id: 'home', label: t('customer.navHome'), Icon: Store },
    { id: 'track', label: t('customer.navTrack'), Icon: MapPin },
    { id: 'orders', label: t('customer.navOrders'), Icon: Clock },
    { id: 'profile', label: t('customer.navProfile'), Icon: User },
  ];

  return (
    <div className="mx-auto max-w-6xl px-4 pb-24 pt-4">
      {toast && (
        <div className="fixed left-4 right-4 top-16 z-50 mx-auto max-w-sm rounded-xl bg-[#006E3A] px-4 py-3 text-center text-sm font-semibold text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* Desktop Sub-Nav */}
      <div className="hidden md:flex items-center justify-between gap-4 border-b border-slate-200 pb-3 mb-5">
        <div className="flex items-center gap-6">
          {navItems.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`pb-1 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                tab === id
                  ? 'border-[#006E3A] text-[#006E3A]'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        {cartCount > 0 && (
          <button
            type="button"
            onClick={() => setCheckoutOpen(true)}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#006E3A] px-4 text-xs font-semibold text-white cursor-pointer tabular-nums"
          >
            <ShoppingBag className="h-4 w-4" />
            <span>
              {t('customer.cart')} · {cartCount} · {formatMoney(total)}
            </span>
          </button>
        )}
      </div>

      {/* TAB: HOME / EXPLORE */}
      {tab === 'home' && !selectedRest && (
        <div className="space-y-5">
          {/* Search + Wilaya Bar */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
            <div className="relative sm:col-span-6">
              <Search className="pointer-events-none absolute top-3.5 start-3.5 h-4 w-4 text-slate-400" />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('common.search')}
                className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white ps-10 pe-4 text-sm outline-none focus:border-[#006E3A]"
              />
            </div>
            <div className="sm:col-span-4">
              <select
                value={wilayaCode}
                onChange={(e) => setWilayaCode(e.target.value)}
                aria-label={t('wilaya.select')}
                className="min-h-[46px] w-full rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium outline-none focus:border-[#006E3A]"
              >
                <option value="all">{t('common.all')}</option>
                {WILAYAS.map((w) => (
                  <option key={w.code} value={w.code}>
                    {w.code} - {locale === 'ar' ? w.ar : w.latin}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={() => setOpenOnly((v) => !v)}
              className={`min-h-[46px] rounded-xl border px-3 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer sm:col-span-2 ${
                openOnly
                  ? 'border-[#006E3A] bg-emerald-50 text-[#006E3A]'
                  : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {t('customer.openOnly')}
            </button>
          </div>

          {/* Categories */}
          <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`min-h-[40px] rounded-lg px-3.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  category === cat
                    ? 'bg-slate-900 text-white'
                    : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
                }`}
              >
                {t(`customer.categories.${cat}`)}
              </button>
            ))}
          </div>

          {/* Restaurant Grid */}
          {restaurants.length === 0 ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              {t('common.noResults')}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {restaurants.map((rest) => {
                const name = locale === 'ar' ? rest.nameAr : rest.nameEn;
                const w = getWilayaByCode(rest.wilayaCode);
                return (
                  <button
                    key={rest.id}
                    type="button"
                    onClick={() => setSelectedRest(rest)}
                    className="group overflow-hidden rounded-2xl border border-slate-200/80 bg-white text-start shadow-sm transition-transform active:scale-[0.99] cursor-pointer"
                  >
                    <div className="aspect-[4/3] w-full overflow-hidden bg-slate-100">
                      <FoodImage
                        src={rest.coverImage}
                        alt={name}
                        className="h-full w-full transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    </div>
                    <div className="p-4">
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-base font-bold text-slate-900 truncate">
                          {name}
                        </h3>
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-900 tabular-nums shrink-0">
                          <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
                          {rest.rating.toFixed(1)}
                        </span>
                      </div>
                      {/* Clean unboxed metadata with typographic separators */}
                      <p className="mt-1.5 text-xs text-slate-500 tabular-nums">
                        <span className={rest.isOpen ? 'font-semibold text-[#006E3A]' : 'font-semibold text-[#C81E2B]'}>
                          {rest.isOpen ? t('common.open') : t('common.closed')}
                        </span>
                        <span className="mx-1.5">·</span>
                        <span>{t(`customer.categories.${rest.category}`)}</span>
                        <span className="mx-1.5">·</span>
                        <span>
                          {rest.avgPrepMin} {t('common.minutes')}
                        </span>
                        <span className="mx-1.5">·</span>
                        <span>{locale === 'ar' ? w.ar : w.latin}</span>
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Selected Restaurant Menu */}
      {tab === 'home' && selectedRest && (
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSelectedRest(null)}
            className="inline-flex min-h-[40px] items-center gap-1.5 text-sm font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            <span>← {t('common.back')}</span>
          </button>

          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white sm:grid sm:grid-cols-12">
            <div className="aspect-[16/9] sm:col-span-5 sm:aspect-auto">
              <FoodImage
                src={selectedRest.coverImage}
                alt={locale === 'ar' ? selectedRest.nameAr : selectedRest.nameEn}
                className="h-full w-full"
              />
            </div>
            <div className="flex flex-col justify-center p-5 sm:col-span-7">
              <h2 className="text-xl font-bold text-slate-900">
                {locale === 'ar' ? selectedRest.nameAr : selectedRest.nameEn}
              </h2>
              <p className="mt-1 text-xs text-slate-500">{selectedRest.address}</p>
              <p className="mt-2 text-xs text-slate-600 tabular-nums">
                <span className={selectedRest.isOpen ? 'font-semibold text-[#006E3A]' : 'font-semibold text-[#C81E2B]'}>
                  {selectedRest.isOpen ? t('common.open') : t('common.closed')}
                </span>
                <span className="mx-1.5">·</span>
                <span>★ {selectedRest.rating.toFixed(1)} ({selectedRest.ratingCount})</span>
                <span className="mx-1.5">·</span>
                <span>{selectedRest.avgPrepMin} {t('common.minutes')}</span>
                <span className="mx-1.5">·</span>
                <span>{formatMoney(db.settings.globalDeliveryFeeDzd)}</span>
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {db.menu
              .filter((m) => m.restaurantId === selectedRest.id)
              .map((dish) => {
                const inCart = cart.find((c) => c.item.id === dish.id)?.qty || 0;
                const dName = locale === 'ar' ? dish.nameAr : dish.nameEn;
                const dDesc = locale === 'ar' ? dish.descAr : dish.descEn;
                return (
                  <div
                    key={dish.id}
                    className={`flex gap-3 rounded-2xl border border-slate-200 bg-white p-3 ${
                      !dish.available ? 'opacity-60' : ''
                    }`}
                  >
                    <FoodImage
                      src={dish.imageUrl}
                      alt={dName}
                      className="h-24 w-24 shrink-0 rounded-xl"
                    />
                    <div className="flex flex-1 flex-col justify-between min-w-0">
                      <div>
                        <h3 className="text-sm font-bold text-slate-900 truncate">
                          {dName}
                        </h3>
                        <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">
                          {dDesc}
                        </p>
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="text-sm font-bold text-slate-900 tabular-nums">
                          {formatMoney(dish.priceDzd)}
                        </span>
                        {!dish.available ? (
                          <span className="text-xs font-semibold text-[#C81E2B]">
                            {t('common.soldOut')}
                          </span>
                        ) : inCart > 0 ? (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => updateCartQty(dish.id, -1)}
                              className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 cursor-pointer"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="min-w-[18px] text-center text-sm font-bold tabular-nums">
                              {inCart}
                            </span>
                            <button
                              type="button"
                              onClick={() => updateCartQty(dish.id, 1)}
                              className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#006E3A] text-white cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => addToCart(dish, selectedRest)}
                            className="min-h-[38px] rounded-lg bg-[#006E3A] px-3 text-xs font-semibold text-white hover:bg-[#00582E] cursor-pointer"
                          >
                            {t('customer.addToCart')}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
          </div>
        </div>
      )}

      {/* TAB: LIVE TRACKING */}
      {tab === 'track' && (
        <div className="space-y-4">
          {!activeOrder ? (
            <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
              <MapPin className="mx-auto h-8 w-8 text-slate-300" />
              <p className="mt-3 text-sm text-slate-600">{t('customer.noActiveOrder')}</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div className="space-y-4 lg:col-span-7">
                <WilayaMap
                  wilayaCode={activeOrder.wilayaCode}
                  restaurantLocation={activeOrder.restaurantLocation}
                  restaurantLabel={
                    locale === 'ar'
                      ? activeOrder.restaurantNameAr
                      : activeOrder.restaurantNameEn
                  }
                  customerLocation={activeOrder.customerLocation}
                  driverLocation={
                    activeOrder.status === 'picked_up'
                      ? activeOrder.driverLocation
                      : undefined
                  }
                  heightClass="h-72 sm:h-96"
                />
              </div>

              <div className="space-y-4 lg:col-span-5">
                <div className="rounded-2xl border border-slate-200 bg-white p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-xs text-slate-500">
                        {activeOrder.id}
                      </div>
                      <h2 className="mt-0.5 text-lg font-bold text-slate-900">
                        {locale === 'ar'
                          ? activeOrder.restaurantNameAr
                          : activeOrder.restaurantNameEn}
                      </h2>
                    </div>
                    <div className="text-end tabular-nums">
                      <div className="text-base font-bold text-[#006E3A]">
                        {formatMoney(activeOrder.totalDzd)}
                      </div>
                      <div className="text-xs text-slate-500">
                        {t(`payments.${activeOrder.paymentMethod}`)} ·{' '}
                        {t(`payments.${activeOrder.paymentStatus === 'pending_verification' ? 'pendingVerification' : activeOrder.paymentStatus}`)}
                      </div>
                    </div>
                  </div>

                  {/* Stepper */}
                  <div className="mt-5 grid grid-cols-6 gap-1">
                    {ORDER_STEPS.map((st, idx) => {
                      const curIdx = ORDER_STEPS.indexOf(activeOrder.status);
                      const done = idx <= curIdx;
                      return (
                        <div key={st} className="space-y-1.5">
                          <div
                            className={`h-1.5 rounded-full ${
                              done ? 'bg-[#006E3A]' : 'bg-slate-200'
                            }`}
                          />
                          <div
                            className={`text-[10px] leading-tight ${
                              done ? 'font-semibold text-slate-900' : 'text-slate-400'
                            }`}
                          >
                            {t(`status.${st}`)}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {activeOrder.deliveryPin && (
                    <div className="mt-4 flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3">
                      <span className="text-xs text-slate-600">
                        {t('customer.deliveryPinHint')}
                      </span>
                      <span className="font-mono text-lg font-bold tracking-widest text-slate-900">
                        {activeOrder.deliveryPin}
                      </span>
                    </div>
                  )}

                  {activeOrder.driverName && (
                    <p className="mt-3 text-xs text-slate-600">
                      {t('customer.driverAssigned')}:{' '}
                      <strong className="text-slate-900">{activeOrder.driverName}</strong>
                      {activeOrder.driverHasTPE && ` · ${t('driver.hasTpeBadge')}`}
                    </p>
                  )}
                </div>

                {activeOrder.paymentMethod === 'qr' && (
                  <QRPaymentPanel
                    payload={activeOrder.qrPayload}
                    amountDzd={activeOrder.totalDzd}
                    isPaid={activeOrder.paymentStatus === 'paid'}
                    onConfirmPaid={() =>
                      updateOrderPayment(activeOrder.id, 'paid', user)
                    }
                  />
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB: ORDER HISTORY */}
      {tab === 'orders' && (
        <div className="space-y-3">
          {myOrders.map((order) => (
            <div
              key={order.id}
              className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div>
                <div className="text-xs text-slate-500 tabular-nums">
                  <span className="font-mono">{order.id}</span>
                  <span className="mx-1.5">·</span>
                  <span>{t(`status.${order.status}`)}</span>
                  <span className="mx-1.5">·</span>
                  <span>{new Date(order.createdAt).toLocaleDateString(locale)}</span>
                </div>
                <div className="mt-1 text-base font-bold text-slate-900">
                  {locale === 'ar' ? order.restaurantNameAr : order.restaurantNameEn}
                </div>
                <div className="mt-0.5 text-xs text-slate-600 tabular-nums">
                  {order.items.reduce((s, i) => s + i.qty, 0)} {t('common.items')} ·{' '}
                  {formatMoney(order.totalDzd)} · {t(`payments.${order.paymentMethod}`)}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {order.status === 'delivered' && !order.rating && (
                  <button
                    type="button"
                    onClick={() => {
                      setRatingTarget(order);
                      setRatingStars(5);
                    }}
                    className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                  >
                    <Star className="h-3.5 w-3.5 text-amber-500" />
                    <span>{t('customer.rateOrder')}</span>
                  </button>
                )}
                {order.rating && (
                  <span className="text-xs font-semibold text-amber-600 tabular-nums">
                    ★ {order.rating}/5
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => handleReorder(order)}
                  className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[#006E3A] px-3.5 text-xs font-semibold text-white hover:bg-[#00582E] cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>{t('customer.reorder')}</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB: PROFILE */}
      {tab === 'profile' && (
        <div className="mx-auto max-w-md space-y-4">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-2">
            <h2 className="text-lg font-bold text-slate-900">{user.displayName}</h2>
            <p className="text-xs text-slate-600 tabular-nums" dir="ltr">
              {user.phone || user.email}
            </p>
            <p className="text-xs text-slate-500">
              {t(`roles.${user.role}`)} · {wilaya.code} {locale === 'ar' ? wilaya.ar : wilaya.latin}
            </p>
          </div>
          <label className="flex min-h-[52px] items-center justify-between rounded-2xl border border-slate-200 bg-white px-5 cursor-pointer">
            <span className="text-sm font-semibold text-slate-800">
              {t('common.liteMode')}
            </span>
            <input
              type="checkbox"
              checked={liteMode}
              onChange={onToggleLiteMode}
              className="h-5 w-5 accent-[#006E3A]"
            />
          </label>
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[48px] w-full rounded-xl border border-red-200 bg-white text-sm font-semibold text-[#C81E2B] hover:bg-red-50 cursor-pointer"
          >
            {t('auth.logout')}
          </button>
        </div>
      )}

      {/* Mobile Floating Cart Trigger */}
      {cartCount > 0 && !checkoutOpen && (
        <button
          type="button"
          onClick={() => setCheckoutOpen(true)}
          className="fixed bottom-20 left-4 right-4 z-30 mx-auto flex min-h-[50px] max-w-md items-center justify-between rounded-xl bg-[#006E3A] px-5 text-sm font-semibold text-white shadow-lg md:hidden cursor-pointer tabular-nums"
        >
          <span>
            {t('customer.cart')} ({cartCount})
          </span>
          <span>{formatMoney(total)}</span>
        </button>
      )}

      {/* Checkout Bottom Sheet / Modal */}
      {checkoutOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h2 className="text-lg font-bold text-slate-900">
                {t('customer.checkout')}
              </h2>
              <button
                type="button"
                onClick={() => setCheckoutOpen(false)}
                className="flex h-10 w-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {cart.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                {t('customer.emptyCart')}
              </p>
            ) : (
              <div className="mt-4 space-y-5">
                {/* Items */}
                <div className="divide-y divide-slate-100">
                  {cart.map((c) => (
                    <div
                      key={c.item.id}
                      className="flex items-center justify-between gap-2 py-2.5"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-slate-900 truncate">
                          {locale === 'ar' ? c.item.nameAr : c.item.nameEn}
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          {formatMoney(c.item.priceDzd)}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => updateCartQty(c.item.id, -1)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 cursor-pointer"
                        >
                          {c.qty === 1 ? (
                            <Trash2 className="h-3.5 w-3.5 text-[#C81E2B]" />
                          ) : (
                            <Minus className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <span className="min-w-[16px] text-center text-sm font-bold tabular-nums">
                          {c.qty}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateCartQty(c.item.id, 1)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#006E3A] text-white cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Draggable Drop-off Map Pin */}
                <WilayaMap
                  wilayaCode={cart[0].restaurant.wilayaCode}
                  restaurantLocation={cart[0].restaurant.location}
                  customerLocation={dropPin}
                  draggableCustomer
                  onCustomerLocationChange={setDropPin}
                  heightClass="h-48"
                />

                <input
                  type="text"
                  value={landmarkNotes}
                  onChange={(e) => setLandmarkNotes(e.target.value)}
                  placeholder={t('common.landmark')}
                  className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm outline-none focus:border-[#006E3A]"
                />

                {/* 3 Algerian Payment Methods */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-700">
                    {t('payments.method')}
                  </div>
                  {(
                    [
                      { id: 'cash', Icon: Banknote },
                      { id: 'tpe', Icon: CreditCard },
                      { id: 'qr', Icon: QrCode },
                    ] as const
                  ).map(({ id, Icon }) => {
                    const active = paymentMethod === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setPaymentMethod(id)}
                        className={`flex min-h-[52px] w-full items-center gap-3 rounded-xl border px-3.5 text-start cursor-pointer ${
                          active
                            ? 'border-[#006E3A] bg-emerald-50/70'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <Icon
                          className={`h-5 w-5 shrink-0 ${
                            active ? 'text-[#006E3A]' : 'text-slate-500'
                          }`}
                        />
                        <div>
                          <div className="text-sm font-semibold text-slate-900">
                            {t(`payments.${id}`)}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {t(`payments.${id}Desc`)}
                          </div>
                        </div>
                      </button>
                    );
                  })}

                  {paymentMethod === 'cash' && (
                    <input
                      type="number"
                      inputMode="numeric"
                      value={changeFor}
                      onChange={(e) => setChangeFor(e.target.value)}
                      placeholder={`${t('payments.changeFor')} (${t('payments.changePlaceholder')})`}
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3.5 text-sm outline-none focus:border-[#006E3A] tabular-nums"
                    />
                  )}
                </div>

                {/* Optional Delivery PIN */}
                <label className="flex items-center gap-2.5 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={requirePin}
                    onChange={(e) => setRequirePin(e.target.checked)}
                    className="h-4 w-4 accent-[#006E3A]"
                  />
                  <span>{t('customer.deliveryPinLabel')}</span>
                </label>

                {/* Summary */}
                <div className="space-y-1 border-t border-slate-100 pt-3 text-sm tabular-nums">
                  <div className="flex justify-between text-slate-600">
                    <span>{t('common.subtotal')}</span>
                    <span>{formatMoney(subtotal)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>{t('common.deliveryFee')}</span>
                    <span>{formatMoney(deliveryFee)}</span>
                  </div>
                  <div className="flex justify-between pt-1 text-base font-bold text-slate-900">
                    <span>{t('common.total')}</span>
                    <span>{formatMoney(total)}</span>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handlePlaceOrder}
                  className="min-h-[50px] w-full rounded-xl bg-[#006E3A] text-sm font-semibold text-white hover:bg-[#00582E] cursor-pointer"
                >
                  {t('customer.placeOrder')}
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Rating Modal */}
      {ratingTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              {t('customer.rateOrder')}
            </h3>
            <div className="mt-4 flex justify-center gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setRatingStars(n)}
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center cursor-pointer"
                >
                  <Star
                    className={`h-7 w-7 ${
                      n <= ratingStars
                        ? 'fill-amber-400 text-amber-400'
                        : 'text-slate-300'
                    }`}
                  />
                </button>
              ))}
            </div>
            <textarea
              rows={2}
              value={ratingComment}
              onChange={(e) => setRatingComment(e.target.value)}
              placeholder={t('common.notes')}
              className="mt-4 w-full rounded-xl border border-slate-300 p-3 text-sm outline-none focus:border-[#006E3A]"
            />
            <div className="mt-4 flex gap-2">
              <button
                type="button"
                onClick={() => setRatingTarget(null)}
                className="min-h-[44px] flex-1 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 cursor-pointer"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={handleSubmitRating}
                className="min-h-[44px] flex-1 rounded-xl bg-[#006E3A] text-sm font-semibold text-white cursor-pointer"
              >
                {t('customer.submitRating')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mobile Bottom Tab Bar */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-4 items-center border-t border-slate-200 bg-white/95 backdrop-blur-md pb-safe md:hidden">
        {navItems.map(({ id, label, Icon }) => {
          const active = tab === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`flex min-h-[44px] flex-col items-center justify-center gap-0.5 cursor-pointer ${
                active ? 'text-[#006E3A]' : 'text-slate-500'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span className="text-[11px] font-semibold">{label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
