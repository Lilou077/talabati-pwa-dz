import jsQR from 'jsqr';
import { Camera, CheckCircle2, QrCode, X } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useRef, useState } from 'react';
import { useI18n } from '../i18n/I18nContext';

interface QRPaymentPanelProps {
  payload: string;
  amountDzd: number;
  isPaid: boolean;
  canScanVerify?: boolean;
  onConfirmPaid?: () => void;
}

export function QRPaymentPanel({
  payload,
  amountDzd,
  isPaid,
  canScanVerify = true,
  onConfirmPaid,
}: QRPaymentPanelProps) {
  const { t, formatMoney } = useI18n();
  const [qrUrl, setQrUrl] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [verifiedValue, setVerifiedValue] = useState('');
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(payload, {
      width: 240,
      margin: 2,
      color: { dark: '#0F172A', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [payload]);

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setScanning(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const handleScanSuccess = (raw: string) => {
    stopCamera();
    if (raw === payload || raw.startsWith('TALABATI|')) {
      setVerifiedValue(raw);
      onConfirmPaid?.();
    } else {
      setScanError(raw.slice(0, 60));
    }
  };

  const startScan = async () => {
    setScanError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError(t('payments.qrCameraUnavailable'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanning(true);

      const video = videoRef.current;
      if (!video) return;
      video.srcObject = stream;
      await video.play();

      const hasNativeDetector =
        typeof (window as unknown as { BarcodeDetector?: unknown }).BarcodeDetector ===
        'function';
      const detector = hasNativeDetector
        ? new (
            window as unknown as {
              BarcodeDetector: new (opts: { formats: string[] }) => {
                detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
              };
            }
          ).BarcodeDetector({ formats: ['qr_code'] })
        : null;

      const tick = async () => {
        if (!streamRef.current || !videoRef.current) return;
        if (videoRef.current.readyState >= 2) {
          if (detector) {
            try {
              const codes = await detector.detect(videoRef.current);
              if (codes[0]?.rawValue) {
                handleScanSuccess(codes[0].rawValue);
                return;
              }
            } catch {
              // continue with jsQR fallback
            }
          }
          const canvas = canvasRef.current;
          if (canvas) {
            const ctx = canvas.getContext('2d');
            if (ctx) {
              canvas.width = videoRef.current.videoWidth;
              canvas.height = videoRef.current.videoHeight;
              ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(imgData.data, imgData.width, imgData.height);
              if (code?.data) {
                handleScanSuccess(code.data);
                return;
              }
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };
      rafRef.current = requestAnimationFrame(tick);
    } catch {
      setScanError(t('payments.qrCameraUnavailable'));
      stopCamera();
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
          <QrCode className="h-4 w-4 text-[#006E3A]" />
          <span>{t('payments.qr')}</span>
        </div>
        <span
          className={`text-xs font-semibold tabular-nums ${
            isPaid ? 'text-[#006E3A]' : 'text-amber-700'
          }`}
        >
          {isPaid ? t('payments.paid') : t('payments.pendingVerification')}
        </span>
      </div>

      <div className="mt-4 flex flex-col items-center gap-3">
        {qrUrl ? (
          <img
            src={qrUrl}
            alt={payload}
            className="h-44 w-44 rounded-xl border border-slate-100 bg-white p-1"
          />
        ) : (
          <div className="flex h-44 w-44 items-center justify-center rounded-xl bg-slate-100 text-xs text-slate-500">
            {t('common.loading')}
          </div>
        )}
        <div className="text-center">
          <div className="text-lg font-bold text-slate-900 tabular-nums">
            {formatMoney(amountDzd)}
          </div>
          <div className="mt-0.5 font-mono text-[11px] text-slate-500 break-all">
            {payload}
          </div>
        </div>
      </div>

      {isPaid && (
        <div className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-[#006E3A]">
          <CheckCircle2 className="h-4 w-4" />
          <span>
            {t('payments.paid')} {verifiedValue ? `· ${verifiedValue.split('|')[1]}` : ''}
          </span>
        </div>
      )}

      {!isPaid && canScanVerify && (
        <div className="mt-4 space-y-2.5">
          {scanning ? (
            <div className="relative overflow-hidden rounded-xl bg-black">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-52 w-full object-cover"
              />
              <canvas ref={canvasRef} className="hidden" />
              <button
                type="button"
                onClick={stopCamera}
                className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full bg-black/70 text-white cursor-pointer"
                aria-label={t('common.close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                type="button"
                onClick={startScan}
                className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
              >
                <Camera className="h-4 w-4 text-[#006E3A]" />
                <span>{t('payments.qrScan')}</span>
              </button>
              {onConfirmPaid && (
                <button
                  type="button"
                  onClick={onConfirmPaid}
                  className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl bg-[#006E3A] px-4 text-sm font-semibold text-white hover:bg-[#00582E] cursor-pointer"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  <span>{t('payments.qrManualVerify')}</span>
                </button>
              )}
            </div>
          )}

          {scanError && (
            <p className="text-center text-xs text-amber-700">{scanError}</p>
          )}
        </div>
      )}
    </div>
  );
}
