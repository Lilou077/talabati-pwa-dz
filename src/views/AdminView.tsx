import {
  CheckCircle2,
  ClipboardList,
  Database,
  Download,
  LayoutDashboard,
  RefreshCw,
  RotateCcw,
  Settings,
  Trash2,
  Users,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  bootstrapFirestore,
  checkDatabaseHealth,
  clearDemoData,
  seedSampleReadyState,
  type CollectionHealthItem,
} from '../db/bootstrapFirestore';
import { useI18n } from '../i18n/I18nContext';
import {
  exportLocalDbJson,
  resetLocalDb,
  setAccountStatus,
  setRestaurantStatus,
  updatePlatformSettings,
  updateRestaurantCommission,
  type LocalDbState,
} from '../lib/store';
import type { UserProfile } from '../types';

type Tab = 'overview' | 'accounts' | 'orders' | 'settings';

export function AdminView({
  user,
  db,
}: {
  user: UserProfile;
  db: LocalDbState;
}) {
  const { t, locale, formatMoney } = useI18n();
  const [tab, setTab] = useState<Tab>('overview');
  const [globalFee, setGlobalFee] = useState(
    String(db.settings.globalDeliveryFeeDzd)
  );
  const [defaultComm, setDefaultComm] = useState(
    String(db.settings.defaultCommissionPct)
  );
  const [savedNotice, setSavedNotice] = useState('');
  const [dbHealth, setDbHealth] = useState<CollectionHealthItem[]>([]);
  const [healthBusy, setHealthBusy] = useState(false);
  const [healthNotice, setHealthNotice] = useState('');

  const refreshHealth = async () => {
    setHealthBusy(true);
    try {
      const items = await checkDatabaseHealth(user);
      setDbHealth(items);
    } finally {
      setHealthBusy(false);
    }
  };

  useEffect(() => {
    refreshHealth();
  }, [user.uid, db.orders.length, db.restaurants.length, db.users.length, db.auditLogs.length]);

  const handleRepair = async () => {
    setHealthBusy(true);
    setHealthNotice('');
    try {
      await bootstrapFirestore(user, { force: true });
      await refreshHealth();
      setHealthNotice(t('admin.dbBootstrapped'));
    } finally {
      setHealthBusy(false);
    }
  };

  const handleSeedSample = async () => {
    setHealthBusy(true);
    setHealthNotice('');
    try {
      await seedSampleReadyState(user);
      await refreshHealth();
      setHealthNotice(t('admin.dbSeeded'));
    } finally {
      setHealthBusy(false);
    }
  };

  const handleClearDemo = async () => {
    setHealthBusy(true);
    setHealthNotice('');
    try {
      await clearDemoData(user);
      await refreshHealth();
      setHealthNotice(t('admin.dbCleared'));
    } finally {
      setHealthBusy(false);
    }
  };

  const validOrders = db.orders.filter((o) => o.status !== 'cancelled');
  const totalRevenue = validOrders.reduce((s, o) => s + o.totalDzd, 0);
  const openRests = db.restaurants.filter(
    (r) => r.status === 'active' && r.isOpen
  ).length;
  const activeDrivers = db.users.filter(
    (u) => u.role === 'driver' && u.status === 'active' && u.isAvailable
  ).length;

  const breakdown = {
    cash: validOrders
      .filter((o) => o.paymentMethod === 'cash')
      .reduce((s, o) => s + o.totalDzd, 0),
    tpe: validOrders
      .filter((o) => o.paymentMethod === 'tpe')
      .reduce((s, o) => s + o.totalDzd, 0),
    qr: validOrders
      .filter((o) => o.paymentMethod === 'qr')
      .reduce((s, o) => s + o.totalDzd, 0),
  };

  const handleExport = () => {
    const blob = new Blob([exportLocalDbJson()], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `talabati-export-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    updatePlatformSettings(
      {
        globalDeliveryFeeDzd: Math.max(0, Number(globalFee) || 0),
        defaultCommissionPct: Math.min(50, Math.max(0, Number(defaultComm) || 0)),
      },
      user
    );
    setSavedNotice(t('admin.saved'));
    window.setTimeout(() => setSavedNotice(''), 2500);
  };

  const handleReset = () => {
    resetLocalDb();
    setSavedNotice(t('admin.saved'));
    window.setTimeout(() => setSavedNotice(''), 2500);
  };

  const tabs: { id: Tab; label: string; Icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: t('admin.navOverview'), Icon: LayoutDashboard },
    { id: 'accounts', label: t('admin.navAccounts'), Icon: Users },
    { id: 'orders', label: t('admin.navOrders'), Icon: ClipboardList },
    { id: 'settings', label: t('admin.navSettings'), Icon: Settings },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 pb-24 pt-4">
      {/* Nav Tabs */}
      <div className="no-scrollbar flex items-center gap-2 overflow-x-auto border-b border-slate-200 pb-2">
        {tabs.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`inline-flex min-h-[42px] items-center gap-2 rounded-lg px-4 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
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

      {/* OVERVIEW */}
      {tab === 'overview' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {[
              { label: t('admin.totalRevenue'), val: formatMoney(totalRevenue) },
              { label: t('admin.totalOrders'), val: String(db.orders.length) },
              { label: t('admin.activeDrivers'), val: String(activeDrivers) },
              { label: t('admin.openRestaurants'), val: String(openRests) },
            ].map((kpi) => (
              <div
                key={kpi.label}
                className="rounded-2xl border border-slate-200 bg-white p-5"
              >
                <div className="text-xs text-slate-500">{kpi.label}</div>
                <div className="mt-1 text-2xl font-bold text-slate-900 tabular-nums">
                  {kpi.val}
                </div>
              </div>
            ))}
          </div>

          {/* Database Health & Init Card */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <Database className="h-4 w-4 text-[#006E3A]" />
                <h2 className="text-base font-bold text-slate-900">
                  {t('admin.dbHealthTitle')}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={healthBusy}
                  onClick={handleRepair}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-[#006E3A] px-3 text-xs font-semibold text-white hover:bg-[#00582E] disabled:opacity-60 cursor-pointer"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${healthBusy ? 'animate-spin' : ''}`} />
                  <span>{t('admin.dbRepair')}</span>
                </button>
                <button
                  type="button"
                  disabled={healthBusy}
                  onClick={handleSeedSample}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-[#006E3A]" />
                  <span>{t('admin.dbSeedSample')}</span>
                </button>
                <button
                  type="button"
                  disabled={healthBusy}
                  onClick={handleClearDemo}
                  className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 text-xs font-semibold text-[#C81E2B] hover:bg-red-50 disabled:opacity-60 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>{t('admin.dbClearDemo')}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              {dbHealth.map((col) => (
                <div
                  key={col.name}
                  className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5"
                >
                  <div className="font-mono text-xs font-semibold text-slate-800 truncate">
                    {col.name}
                  </div>
                  <div className="mt-1 text-xs tabular-nums">
                    <span
                      className={
                        col.ready
                          ? 'font-semibold text-[#006E3A]'
                          : 'font-semibold text-amber-700'
                      }
                    >
                      {col.ready ? t('admin.dbReady') : t('admin.dbEmpty')}
                    </span>
                    <span className="mx-1 text-slate-300">·</span>
                    <span className="text-slate-600">{col.count}</span>
                  </div>
                </div>
              ))}
            </div>

            {healthNotice && (
              <p className="text-xs font-semibold text-[#006E3A]">{healthNotice}</p>
            )}
          </div>

          {/* Payment Breakdown */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-base font-bold text-slate-900">
              {t('admin.paymentBreakdown')}
            </h2>
            {(['cash', 'tpe', 'qr'] as const).map((method) => {
              const val = breakdown[method];
              const pct = totalRevenue > 0 ? Math.round((val / totalRevenue) * 100) : 0;
              return (
                <div key={method} className="space-y-1">
                  <div className="flex justify-between text-sm tabular-nums">
                    <span className="font-semibold text-slate-800">
                      {t(`payments.${method}`)}
                    </span>
                    <span className="text-slate-600">
                      {formatMoney(val)} · {pct}%
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-[#006E3A]"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Audit Logs */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-bold text-slate-900 mb-3">
              {t('admin.auditLogs')}
            </h2>
            <div className="divide-y divide-slate-100">
              {db.auditLogs.slice(0, 10).map((log) => (
                <div
                  key={log.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <div>
                    <span className="font-semibold text-slate-900">
                      {log.action}
                    </span>
                    <span className="mx-1.5 text-slate-300">·</span>
                    <span className="text-slate-600">{log.target}</span>
                  </div>
                  <span className="text-slate-400 tabular-nums">
                    {new Date(log.createdAt).toLocaleString(locale)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ACCOUNTS */}
      {tab === 'accounts' && (
        <div className="space-y-5">
          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-bold text-slate-900 mb-3">
              {t('customer.navHome')} ({db.restaurants.length})
            </h2>
            <div className="divide-y divide-slate-100">
              {db.restaurants.map((r) => (
                <div
                  key={r.id}
                  className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="text-sm font-bold text-slate-900">
                      {locale === 'ar' ? r.nameAr : r.nameEn}
                    </div>
                    <div className="text-xs text-slate-500 tabular-nums">
                      Wilaya {r.wilayaCode} · {r.status} · {r.commissionPct}%
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={40}
                      defaultValue={r.commissionPct}
                      onBlur={(e) =>
                        updateRestaurantCommission(r.id, Number(e.target.value), user)
                      }
                      aria-label={t('admin.perRestaurantCommission')}
                      className="min-h-[38px] w-16 rounded-lg border border-slate-300 px-2 text-center text-xs tabular-nums"
                    />
                    {r.status !== 'active' && (
                      <button
                        type="button"
                        onClick={() => setRestaurantStatus(r.id, 'active', user)}
                        className="min-h-[38px] rounded-lg bg-[#006E3A] px-3 text-xs font-semibold text-white cursor-pointer"
                      >
                        {t('admin.approve')}
                      </button>
                    )}
                    {r.status !== 'blocked' ? (
                      <button
                        type="button"
                        onClick={() => setRestaurantStatus(r.id, 'blocked', user)}
                        className="min-h-[38px] rounded-lg border border-red-200 px-3 text-xs font-semibold text-[#C81E2B] cursor-pointer"
                      >
                        {t('admin.block')}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setRestaurantStatus(r.id, 'active', user)}
                        className="min-h-[38px] rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-800 cursor-pointer"
                      >
                        {t('admin.unblock')}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-bold text-slate-900 mb-3">
              {t('roles.driver')} ({db.users.filter((u) => u.role === 'driver').length})
            </h2>
            <div className="divide-y divide-slate-100">
              {db.users
                .filter((u) => u.role === 'driver')
                .map((d) => (
                  <div
                    key={d.uid}
                    className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div>
                      <div className="text-sm font-bold text-slate-900">
                        {d.displayName}
                      </div>
                      <div className="text-xs text-slate-500 tabular-nums">
                        {d.phone} · Wilaya {d.wilayaCode} · {d.status}
                        {d.hasTPE ? ` · ${t('driver.hasTpeBadge')}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {d.status !== 'active' && (
                        <button
                          type="button"
                          onClick={() => setAccountStatus(d.uid, 'active', user)}
                          className="min-h-[38px] rounded-lg bg-[#006E3A] px-3 text-xs font-semibold text-white cursor-pointer"
                        >
                          {t('admin.approve')}
                        </button>
                      )}
                      {d.status !== 'blocked' ? (
                        <button
                          type="button"
                          onClick={() => setAccountStatus(d.uid, 'blocked', user)}
                          className="min-h-[38px] rounded-lg border border-red-200 px-3 text-xs font-semibold text-[#C81E2B] cursor-pointer"
                        >
                          {t('admin.block')}
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setAccountStatus(d.uid, 'active', user)}
                          className="min-h-[38px] rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-800 cursor-pointer"
                        >
                          {t('admin.unblock')}
                        </button>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {/* ORDER INSPECTOR */}
      {tab === 'orders' && (
        <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table className="w-full text-start text-xs">
            <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
              <tr>
                <th className="p-3 text-start font-semibold">ID</th>
                <th className="p-3 text-start font-semibold">{t('roles.restaurant')}</th>
                <th className="p-3 text-start font-semibold">{t('common.status')}</th>
                <th className="p-3 text-start font-semibold">{t('payments.method')}</th>
                <th className="p-3 text-start font-semibold">{t('common.total')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {db.orders.map((o) => (
                <tr key={o.id}>
                  <td className="p-3 font-mono font-semibold text-slate-900">{o.id}</td>
                  <td className="p-3 text-slate-800">
                    {locale === 'ar' ? o.restaurantNameAr : o.restaurantNameEn}
                  </td>
                  <td className="p-3 text-slate-700">{t(`status.${o.status}`)}</td>
                  <td className="p-3 text-slate-700">
                    {t(`payments.${o.paymentMethod}`)} ·{' '}
                    {t(`payments.${o.paymentStatus === 'pending_verification' ? 'pendingVerification' : o.paymentStatus}`)}
                  </td>
                  <td className="p-3 font-semibold text-slate-900">
                    {formatMoney(o.totalDzd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* SETTINGS */}
      {tab === 'settings' && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <form
            onSubmit={handleSaveSettings}
            className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5"
          >
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('admin.globalFee')}
              </label>
              <input
                type="number"
                value={globalFee}
                onChange={(e) => setGlobalFee(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm tabular-nums outline-none focus:border-[#006E3A]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {t('admin.defaultCommission')}
              </label>
              <input
                type="number"
                value={defaultComm}
                onChange={(e) => setDefaultComm(e.target.value)}
                className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm tabular-nums outline-none focus:border-[#006E3A]"
              />
            </div>
            <button
              type="submit"
              className="min-h-[46px] w-full rounded-xl bg-[#006E3A] text-sm font-semibold text-white cursor-pointer"
            >
              {t('common.save')}
            </button>
            {savedNotice && (
              <p className="text-xs font-semibold text-[#006E3A]">{savedNotice}</p>
            )}
          </form>

          <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
            <button
              type="button"
              onClick={handleExport}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <Download className="h-4 w-4 text-[#006E3A]" />
              <span>{t('admin.exportData')}</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-red-200 bg-white text-sm font-semibold text-[#C81E2B] hover:bg-red-50 cursor-pointer"
            >
              <RotateCcw className="h-4 w-4" />
              <span>{t('admin.resetDemo')}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
