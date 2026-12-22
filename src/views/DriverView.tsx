import {
  CheckCircle2,
  CreditCard,
  MapPin,
  Navigation,
  ShieldCheck,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { QRPaymentPanel } from '../components/QRPaymentPanel';
import { WilayaMap } from '../components/WilayaMap';
import { useI18n } from '../i18n/I18nContext';
import { shouldSendLocationUpdate } from '../lib/geo';
import {
  claimOrderAtomic,
  toggleDriverAvailability,
  updateDriverOrderLocation,
  updateOrderPayment,
  updateOrderStatus,
  type LocalDbState,
} from '../lib/store';
import type { UserProfile } from '../types';

export function DriverView({
  user,
  db,
}: {
  user: UserProfile;
  db: LocalDbState;
}) {
  const { t, locale, formatMoney } = useI18n();
  const [message, setMessage] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [tpeRef, setTpeRef] = useState('');
  const [trackingLive, setTrackingLive] = useState(false);
  const watchIdRef = useRef<number | null>(null);
  const lastSentRef = useRef<{ lat: number; lng: number; ts: number } | null>(null);

  const liveDriver =
    db.users.find((u) => u.uid === user.uid) || user;
  const isAvailable = Boolean(liveDriver.isAvailable);

  const availableJobs = useMemo(
    () =>
      db.orders.filter(
        (o) =>
          o.status === 'ready' &&
          !o.driverId &&
          o.wilayaCode === liveDriver.wilayaCode
      ),
    [db.orders, liveDriver.wilayaCode]
  );

  const activeOrder = useMemo(
    () =>
      db.orders.find(
        (o) =>
          o.driverId === user.uid &&
          !['delivered', 'cancelled'].includes(o.status)
      ) || null,
    [db.orders, user.uid]
  );

  const completed = useMemo(
    () => db.orders.filter((o) => o.driverId === user.uid && o.status === 'delivered'),
    [db.orders, user.uid]
  );

  const stopGpsWatch = () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setTrackingLive(false);
  };

  // Auto-stop GPS when order completes, cancels, unmounts, or tab backgrounds
  useEffect(() => {
    if (!activeOrder || activeOrder.status !== 'picked_up') {
      stopGpsWatch();
    }
  }, [activeOrder?.id, activeOrder?.status]);

  useEffect(() => {
    const onVis = () => {
      if (document.hidden) stopGpsWatch();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('visibilitychange', onVis);
      stopGpsWatch();
    };
  }, []);

  const startGpsWatch = () => {
    if (!activeOrder || !navigator.geolocation) return;
    stopGpsWatch();
    setTrackingLive(true);
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (
          shouldSendLocationUpdate(
            lastSentRef.current,
            next,
            pos.coords.accuracy ?? null
          )
        ) {
          lastSentRef.current = { ...next, ts: Date.now() };
          updateDriverOrderLocation(activeOrder.id, next, user);
        }
      },
      () => {
        stopGpsWatch();
      },
      { enableHighAccuracy: true, maximumAge: 4000, timeout: 10000 }
    );
  };

  const handleSimulateStep = () => {
    if (!activeOrder) return;
    const cur = activeOrder.driverLocation || activeOrder.restaurantLocation;
    const dest = activeOrder.customerLocation;
    const next = {
      lat: cur.lat + (dest.lat - cur.lat) * 0.28,
      lng: cur.lng + (dest.lng - cur.lng) * 0.28,
    };
    updateDriverOrderLocation(activeOrder.id, next, user);
  };

  const handleClaim = async (orderId: string) => {
    setMessage('');
    const res = await claimOrderAtomic(orderId, liveDriver);
    if (!res.ok) {
      setMessage(t('driver.claimConflict'));
      return;
    }
    setMessage(t('driver.claimedSuccess'));
  };

  const handleStartPickup = async () => {
    if (!activeOrder) return;
    await updateOrderStatus(activeOrder.id, 'picked_up', user, {
      driverLocation: activeOrder.restaurantLocation,
      driverLastUpdate: Date.now(),
    });
  };

  const handleCompleteDelivery = async () => {
    if (!activeOrder) return;
    if (activeOrder.deliveryPin && pinInput.trim() !== activeOrder.deliveryPin) {
      setMessage(t('driver.pinMismatch'));
      return;
    }
    stopGpsWatch();
    await updateOrderStatus(activeOrder.id, 'delivered', user, {
      paymentStatus:
        activeOrder.paymentMethod === 'cash' ? 'paid' : activeOrder.paymentStatus,
    });
    setPinInput('');
    setTpeRef('');
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 pb-24 pt-4">
      {/* Driver Header Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-lg font-bold text-slate-900">
            {liveDriver.displayName}
          </h1>
          <p className="text-xs text-slate-500 tabular-nums">
            {t('auth.wilayaLabel')} {liveDriver.wilayaCode}
            {liveDriver.hasTPE && (
              <>
                <span className="mx-1.5">·</span>
                <span className="font-semibold text-[#006E3A]">
                  {t('driver.hasTpeBadge')}
                </span>
              </>
            )}
            <span className="mx-1.5">·</span>
            <span>
              {completed.length} {t('status.delivered')}
            </span>
          </p>
        </div>

        <button
          type="button"
          onClick={() => toggleDriverAvailability(user.uid, !isAvailable)}
          className={`min-h-[44px] rounded-xl px-5 text-sm font-semibold transition-colors cursor-pointer ${
            isAvailable
              ? 'bg-[#006E3A] text-white'
              : 'bg-slate-200 text-slate-700'
          }`}
        >
          {isAvailable ? t('common.online') : t('common.offline')}
        </button>
      </div>

      {message && (
        <div className="rounded-xl bg-slate-900 px-4 py-3 text-center text-xs font-semibold text-white">
          {message}
        </div>
      )}

      {/* Active Delivery */}
      {activeOrder && (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <WilayaMap
              wilayaCode={activeOrder.wilayaCode}
              restaurantLocation={activeOrder.restaurantLocation}
              customerLocation={activeOrder.customerLocation}
              driverLocation={
                activeOrder.status === 'picked_up'
                  ? activeOrder.driverLocation || activeOrder.restaurantLocation
                  : undefined
              }
              showNavLinks
              heightClass="h-72 sm:h-96"
            />
          </div>

          <div className="space-y-4 lg:col-span-5">
            <div className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-mono text-xs text-slate-500">
                    {activeOrder.id}
                  </div>
                  <h2 className="text-base font-bold text-slate-900">
                    {locale === 'ar'
                      ? activeOrder.restaurantNameAr
                      : activeOrder.restaurantNameEn}
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-600">
                    {activeOrder.customerName} · {activeOrder.customerPhone}
                  </p>
                </div>
                <span className="text-base font-bold text-[#006E3A] tabular-nums">
                  {formatMoney(activeOrder.totalDzd)}
                </span>
              </div>

              {activeOrder.landmarkNotes && (
                <div className="rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
                  <MapPin className="inline h-3.5 w-3.5 me-1 text-[#006E3A]" />
                  {activeOrder.landmarkNotes}
                </div>
              )}

              {activeOrder.paymentMethod === 'cash' && activeOrder.changeForDzd && (
                <p className="text-xs font-semibold text-amber-700 tabular-nums">
                  {t('payments.changeFor')}: {formatMoney(activeOrder.changeForDzd)}
                </p>
              )}

              {activeOrder.status !== 'picked_up' ? (
                <button
                  type="button"
                  onClick={handleStartPickup}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#006E3A] text-sm font-semibold text-white cursor-pointer"
                >
                  <Navigation className="h-4 w-4" />
                  <span>{t('driver.startPickup')}</span>
                </button>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={trackingLive ? stopGpsWatch : startGpsWatch}
                      className={`min-h-[42px] rounded-xl border text-xs font-semibold cursor-pointer ${
                        trackingLive
                          ? 'border-[#006E3A] bg-emerald-50 text-[#006E3A]'
                          : 'border-slate-200 bg-white text-slate-800'
                      }`}
                    >
                      {trackingLive ? t('driver.gpsStop') : t('driver.gpsLive')}
                    </button>
                    <button
                      type="button"
                      onClick={handleSimulateStep}
                      className="min-h-[42px] rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                    >
                      {t('driver.gpsSim')}
                    </button>
                  </div>

                  {activeOrder.deliveryPin && (
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={pinInput}
                      onChange={(e) => setPinInput(e.target.value)}
                      placeholder={t('driver.enterPin')}
                      className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-center font-mono text-base font-bold tracking-widest outline-none focus:border-[#006E3A]"
                    />
                  )}

                  <button
                    type="button"
                    onClick={handleCompleteDelivery}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-slate-900 text-sm font-semibold text-white cursor-pointer"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>{t('driver.completeDelivery')}</span>
                  </button>
                </div>
              )}
            </div>

            {/* TPE Receipt Confirmation */}
            {activeOrder.paymentMethod === 'tpe' &&
              activeOrder.paymentStatus !== 'paid' && (
                <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-3">
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                    <CreditCard className="h-4 w-4 text-[#006E3A]" />
                    <span>{t('driver.confirmTpe')}</span>
                  </div>
                  <input
                    type="text"
                    value={tpeRef}
                    onChange={(e) => setTpeRef(e.target.value)}
                    placeholder={t('payments.tpeRefPlaceholder')}
                    className="min-h-[44px] w-full rounded-xl border border-slate-300 px-3 text-sm outline-none focus:border-[#006E3A]"
                  />
                  <button
                    type="button"
                    disabled={!tpeRef.trim()}
                    onClick={() =>
                      updateOrderPayment(activeOrder.id, 'paid', user, tpeRef.trim())
                    }
                    className="min-h-[44px] w-full rounded-xl bg-[#006E3A] text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                  >
                    {t('payments.tpeConfirm')}
                  </button>
                </div>
              )}

            {/* QR Scan & Verify */}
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

      {/* Available Jobs Queue */}
      <div className="space-y-3">
        <h2 className="text-base font-bold text-slate-900">
          {t('driver.navJobs')} ({availableJobs.length})
        </h2>
        {availableJobs.length === 0 ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            {t('driver.noAvailableJobs')}
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {availableJobs.map((job) => (
              <div
                key={job.id}
                className="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4"
              >
                <div>
                  <div className="flex items-center justify-between text-xs text-slate-500 tabular-nums">
                    <span className="font-mono font-semibold text-slate-800">
                      {job.id}
                    </span>
                    <span className="font-bold text-[#006E3A]">
                      {formatMoney(job.totalDzd)}
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-bold text-slate-900">
                    {locale === 'ar' ? job.restaurantNameAr : job.restaurantNameEn}
                  </div>
                  <div className="mt-1 text-xs text-slate-600">
                    {job.landmarkNotes || job.customerName} ·{' '}
                    {t(`payments.${job.paymentMethod}`)}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!isAvailable}
                  onClick={() => handleClaim(job.id)}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[#006E3A] text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4" />
                  <span>{t('driver.claimOrder')}</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
