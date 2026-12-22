import {
  BarChart3,
  ClipboardList,
  ImagePlus,
  Plus,
  Trash2,
  UtensilsCrossed,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useI18n } from '../i18n/I18nContext';
import { compressToWebP } from '../lib/imageCompress';
import {
  deleteMenuItem,
  saveMenuItem,
  toggleRestaurantOpen,
  updateOrderStatus,
  type LocalDbState,
} from '../lib/store';
import type { DishCategory, MenuItem, UserProfile } from '../types';

type Tab = 'queue' | 'menu' | 'stats';

export function RestaurantView({
  user,
  db,
}: {
  user: UserProfile;
  db: LocalDbState;
}) {
  const { t, locale, formatMoney } = useI18n();
  const [tab, setTab] = useState<Tab>('queue');
  const [editing, setEditing] = useState<Partial<MenuItem> | null>(null);
  const [imgInfo, setImgInfo] = useState('');

  const restaurant =
    db.restaurants.find((r) => r.id === user.restaurantId) ||
    db.restaurants.find((r) => r.ownerUid === user.uid) ||
    db.restaurants[0];

  const orders = useMemo(
    () =>
      db.orders
        .filter((o) => o.restaurantId === restaurant?.id)
        .sort((a, b) => b.createdAt - a.createdAt),
    [db.orders, restaurant?.id]
  );

  const menu = useMemo(
    () => db.menu.filter((m) => m.restaurantId === restaurant?.id),
    [db.menu, restaurant?.id]
  );

  const completedOrders = orders.filter((o) => o.status === 'delivered');
  const dailySales = completedOrders.reduce((sum, o) => sum + o.subtotalDzd, 0);
  const pendingSales = orders
    .filter((o) => o.status !== 'cancelled' && o.status !== 'delivered')
    .reduce((sum, o) => sum + o.subtotalDzd, 0);

  const handlePhotoUpload = async (file: File) => {
    setImgInfo(t('common.loading'));
    try {
      const result = await compressToWebP(file, 800, 120 * 1024);
      setEditing((prev) => ({ ...prev, imageUrl: result.dataUrl }));
      setImgInfo(`${result.width}px · ${Math.round(result.bytes / 1024)} KB WebP`);
    } catch {
      setImgInfo('');
    }
  };

  const handleSaveDish = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !restaurant) return;
    const item: MenuItem = {
      id: editing.id || `dish-${Date.now()}`,
      restaurantId: restaurant.id,
      nameAr: editing.nameAr?.trim() || editing.nameEn?.trim() || 'طبق جديد',
      nameEn: editing.nameEn?.trim() || editing.nameAr?.trim() || 'New Dish',
      descAr: editing.descAr?.trim() || '',
      descEn: editing.descEn?.trim() || '',
      priceDzd: Math.max(50, Number(editing.priceDzd) || 0),
      category: editing.category || restaurant.category,
      imageUrl: editing.imageUrl,
      available: editing.available ?? true,
    };
    saveMenuItem(item);
    setEditing(null);
    setImgInfo('');
  };

  if (!restaurant) return null;

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 pb-24 pt-4">
      {/* Header Control Strip */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            {locale === 'ar' ? restaurant.nameAr : restaurant.nameEn}
          </h1>
          <p className="text-xs text-slate-500 tabular-nums">
            {restaurant.address} · {t('common.commission')} {restaurant.commissionPct}%
          </p>
        </div>

        <button
          type="button"
          onClick={() => toggleRestaurantOpen(restaurant.id, !restaurant.isOpen)}
          className={`min-h-[44px] rounded-xl px-5 text-sm font-semibold transition-colors cursor-pointer ${
            restaurant.isOpen
              ? 'bg-[#006E3A] text-white'
              : 'bg-slate-200 text-slate-700'
          }`}
        >
          {restaurant.isOpen ? t('restaurant.openStore') : t('restaurant.closedStore')}
        </button>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 pb-2">
        {(
          [
            { id: 'queue', label: t('restaurant.navQueue'), Icon: ClipboardList },
            { id: 'menu', label: t('restaurant.navMenu'), Icon: UtensilsCrossed },
            { id: 'stats', label: t('restaurant.navStats'), Icon: BarChart3 },
          ] as const
        ).map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg px-4 text-xs font-semibold cursor-pointer ${
              tab === id
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Icon className="h-4 w-4" />
            <span>{label}</span>
          </button>
        ))}
      </div>

      {/* QUEUE */}
      {tab === 'queue' && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {orders.length === 0 ? (
            <div className="col-span-full rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
              {t('restaurant.noOrders')}
            </div>
          ) : (
            orders.map((order) => (
              <div
                key={order.id}
                className="flex flex-col justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-4"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 tabular-nums">
                    <span className="font-mono font-semibold text-slate-800">
                      {order.id}
                    </span>
                    <span className="font-semibold text-[#006E3A]">
                      {t(`status.${order.status}`)}
                    </span>
                  </div>
                  <div className="mt-2 space-y-1">
                    {order.items.map((it) => (
                      <div
                        key={it.menuItemId}
                        className="flex justify-between text-sm text-slate-800"
                      >
                        <span>
                          {it.qty}× {locale === 'ar' ? it.nameAr : it.nameEn}
                        </span>
                        <span className="tabular-nums font-medium">
                          {formatMoney(it.priceDzd * it.qty)}
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-2 text-xs text-slate-500 tabular-nums">
                    {order.customerName} · {t(`payments.${order.paymentMethod}`)} ·{' '}
                    {t('common.total')} {formatMoney(order.totalDzd)}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {order.status === 'placed' && (
                    <>
                      <button
                        type="button"
                        onClick={() => updateOrderStatus(order.id, 'confirmed', user)}
                        className="min-h-[42px] flex-1 rounded-xl bg-[#006E3A] px-3 text-xs font-semibold text-white cursor-pointer"
                      >
                        {t('restaurant.acceptOrder')}
                      </button>
                      <button
                        type="button"
                        onClick={() => updateOrderStatus(order.id, 'cancelled', user)}
                        className="min-h-[42px] rounded-xl border border-red-200 px-3 text-xs font-semibold text-[#C81E2B] cursor-pointer"
                      >
                        {t('restaurant.cancelOrder')}
                      </button>
                    </>
                  )}
                  {order.status === 'confirmed' && (
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(order.id, 'preparing', user)}
                      className="min-h-[42px] flex-1 rounded-xl bg-[#006E3A] px-3 text-xs font-semibold text-white cursor-pointer"
                    >
                      {t('restaurant.markPreparing')}
                    </button>
                  )}
                  {order.status === 'preparing' && (
                    <button
                      type="button"
                      onClick={() => updateOrderStatus(order.id, 'ready', user)}
                      className="min-h-[42px] flex-1 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white cursor-pointer"
                    >
                      {t('restaurant.markReady')}
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* MENU CRUD */}
      {tab === 'menu' && (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setEditing({
                  category: restaurant.category,
                  available: true,
                  priceDzd: 600,
                });
                setImgInfo('');
              }}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#006E3A] px-4 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>{t('restaurant.addDish')}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {menu.map((dish) => (
              <div
                key={dish.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5"
              >
                <div className="flex items-center gap-3 min-w-0">
                  {dish.imageUrl && (
                    <img
                      src={dish.imageUrl}
                      alt={dish.nameEn}
                      loading="lazy"
                      className="h-16 w-16 shrink-0 rounded-xl object-cover"
                    />
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-slate-900 truncate">
                      {locale === 'ar' ? dish.nameAr : dish.nameEn}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      {formatMoney(dish.priceDzd)} ·{' '}
                      {t(`customer.categories.${dish.category}`)}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => saveMenuItem({ ...dish, available: !dish.available })}
                    className={`min-h-[38px] rounded-lg px-2.5 text-xs font-semibold cursor-pointer ${
                      dish.available
                        ? 'bg-emerald-50 text-[#006E3A]'
                        : 'bg-red-50 text-[#C81E2B]'
                    }`}
                  >
                    {dish.available
                      ? t('restaurant.toggleAvailable')
                      : t('restaurant.toggleSoldOut')}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditing(dish);
                      setImgInfo('');
                    }}
                    className="min-h-[38px] rounded-lg border border-slate-200 px-2.5 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    {t('common.edit')}
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteMenuItem(dish.id)}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-[#C81E2B] cursor-pointer"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SALES STATS */}
      {tab === 'stats' && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="text-xs text-slate-500">{t('restaurant.dailySales')}</div>
            <div className="mt-1 text-2xl font-bold text-[#006E3A] tabular-nums">
              {formatMoney(dailySales)}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="text-xs text-slate-500">
              {t('restaurant.completedToday')}
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {completedOrders.length}
            </div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <div className="text-xs text-slate-500">{t('restaurant.avgPrep')}</div>
            <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
              {restaurant.avgPrepMin} {t('common.minutes')}
            </div>
          </div>
          {pendingSales > 0 && (
            <div className="sm:col-span-3 rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-600 tabular-nums">
              {t('restaurant.navQueue')}: {formatMoney(pendingSales)}
            </div>
          )}
        </div>
      )}

      {/* Dish Editor Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <form
            onSubmit={handleSaveDish}
            className="w-full max-w-md space-y-3 rounded-2xl bg-white p-6 shadow-xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                {editing.id ? t('restaurant.editDish') : t('restaurant.addDish')}
              </h3>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              required
              value={editing.nameAr || ''}
              onChange={(e) => setEditing((p) => ({ ...p, nameAr: e.target.value }))}
              placeholder={`${t('restaurant.dishName')} (AR)`}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm outline-none focus:border-[#006E3A]"
            />
            <input
              type="text"
              value={editing.nameEn || ''}
              onChange={(e) => setEditing((p) => ({ ...p, nameEn: e.target.value }))}
              placeholder={`${t('restaurant.dishName')} (EN/ES)`}
              className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm outline-none focus:border-[#006E3A]"
            />
            <div className="grid grid-cols-2 gap-3">
              <input
                type="number"
                required
                min={50}
                value={editing.priceDzd || ''}
                onChange={(e) =>
                  setEditing((p) => ({ ...p, priceDzd: Number(e.target.value) }))
                }
                placeholder={t('restaurant.dishPrice')}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm outline-none tabular-nums focus:border-[#006E3A]"
              />
              <select
                value={editing.category || restaurant.category}
                onChange={(e) =>
                  setEditing((p) => ({
                    ...p,
                    category: e.target.value as DishCategory,
                  }))
                }
                className="min-h-[44px] w-full rounded-xl border border-slate-300 bg-white px-2 text-sm outline-none"
              >
                {(['grills', 'fastfood', 'traditional', 'pizza', 'shawarma'] as const).map(
                  (c) => (
                    <option key={c} value={c}>
                      {t(`customer.categories.${c}`)}
                    </option>
                  )
                )}
              </select>
            </div>
            <textarea
              rows={2}
              value={editing.descAr || ''}
              onChange={(e) => setEditing((p) => ({ ...p, descAr: e.target.value }))}
              placeholder={t('restaurant.dishDesc')}
              className="w-full rounded-xl border border-slate-300 p-3 text-sm outline-none focus:border-[#006E3A]"
            />
            <label className="flex min-h-[46px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100">
              <ImagePlus className="h-4 w-4 text-[#006E3A]" />
              <span>{imgInfo || t('restaurant.dishPhoto')}</span>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) handlePhotoUpload(file);
                }}
              />
            </label>
            <button
              type="submit"
              className="min-h-[46px] w-full rounded-xl bg-[#006E3A] text-sm font-semibold text-white cursor-pointer"
            >
              {t('common.save')}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
