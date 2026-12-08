'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { WifiOff, RefreshCw, X } from 'lucide-react';

function subscribeOnlineStatus(callback) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function getOnlineSnapshot() {
  return navigator.onLine;
}

function getServerSnapshot() {
  return true;
}

export default function PwaManager() {
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    getOnlineSnapshot,
    getServerSnapshot
  );
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const handleOnline = () => setDismissed(false);
    window.addEventListener('online', handleOnline);

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('/sw.js', {
          scope: '/',
          updateViaCache: 'none',
        })
        .catch(() => {});
    }

    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  if (isOnline || dismissed) return null;

  return (
    <div className="pwa-offline-banner" role="status" aria-live="polite">
      <div className="pwa-offline-banner-inner">
        <WifiOff size={15} className="pwa-offline-icon" aria-hidden="true" />
        <span className="pwa-offline-text">
          Koneksi internet terputus. Beberapa fitur AI membutuhkan jaringan aktif.
        </span>
        <div className="pwa-offline-actions">
          <button
            type="button"
            className="pwa-offline-retry"
            onClick={() => window.location.reload()}
          >
            <RefreshCw size={13} aria-hidden="true" />
            <span>Muat ulang</span>
          </button>
          <button
            type="button"
            className="pwa-offline-dismiss"
            onClick={() => setDismissed(true)}
            aria-label="Tutup pemberitahuan offline"
            title="Tutup"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
