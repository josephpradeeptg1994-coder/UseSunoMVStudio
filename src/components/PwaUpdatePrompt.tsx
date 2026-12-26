import { useEffect, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';

export function PwaUpdatePrompt() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [installing, setInstalling] = useState(false);
  const accepted = useRef(false);

  useEffect(() => {
    if (!('serviceWorker' in navigator)) return;
    let registration: ServiceWorkerRegistration | null = null;
    let interval = 0;

    const inspect = (reg: ServiceWorkerRegistration) => {
      registration = reg;
      if (reg.waiting && navigator.serviceWorker.controller) setWaitingWorker(reg.waiting);
    };
    const onUpdateFound = () => {
      if (!registration?.installing) return;
      const worker = registration.installing;
      worker.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) setWaitingWorker(worker);
      });
    };

    void navigator.serviceWorker.getRegistration().then(reg => {
      if (!reg) return;
      inspect(reg);
      reg.addEventListener('updatefound', onUpdateFound);
      void reg.update().catch(() => undefined);
      interval = window.setInterval(() => {
        if (document.visibilityState === 'visible') void reg.update().catch(() => undefined);
      }, 60 * 60 * 1000);
    });

    const onVisible = () => {
      if (document.visibilityState === 'visible' && registration) void registration.update().catch(() => undefined);
    };
    document.addEventListener('visibilitychange', onVisible);
    const onControllerChange = () => {
      if (accepted.current) window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      if (registration) registration.removeEventListener('updatefound', onUpdateFound);
      if (interval) window.clearInterval(interval);
    };
  }, []);

  const applyUpdate = () => {
    if (!waitingWorker) return;
    accepted.current = true;
    setInstalling(true);
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  };

  if (!waitingWorker) return null;
  return <aside className="pwa-update-banner" role="status" aria-live="polite">
    <div className="pwa-update-copy"><strong>{installing ? 'Applying update…' : 'A new Studio version is ready'}</strong><span>{installing ? 'The page will refresh when the new version takes control.' : 'Your current project is saved locally. Refresh to use the latest version.'}</span></div>
    {!installing && <button className="pwa-update-apply" onClick={applyUpdate}><Download size={14}/> Update now</button>}
    <button className="pwa-update-dismiss" aria-label="Dismiss update notice" onClick={() => setWaitingWorker(null)}><X size={15}/></button>
  </aside>;
}
