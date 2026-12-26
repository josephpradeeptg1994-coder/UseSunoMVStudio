import { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, ShieldCheck, X } from 'lucide-react';
import { createIndexedDbResourcePackStore, createUpdateManager, UpdateManagerError, type UpdateCheckResult } from '../updates/manager';
import type { UpdateChannel } from '../updates/manifest';
import { studioVersion } from '../domain/about';

const CHANNEL_KEY = 'usesuno-update-channel';
function configuredManifest(channel: UpdateChannel): string {
  return channel === 'stable'
    ? (import.meta.env.VITE_UPDATE_MANIFEST_STABLE ?? '')
    : (import.meta.env.VITE_UPDATE_MANIFEST_PREVIEW ?? '');
}
function publicKey(): string { return import.meta.env.VITE_UPDATE_PUBLIC_KEY ?? ''; }
function currentChannel(): UpdateChannel {
  try { return localStorage.getItem(CHANNEL_KEY) === 'preview' ? 'preview' : 'stable'; }
  catch { return 'stable'; }
}
async function downloadVerified(url: string, expectedHash: string, filename: string): Promise<void> {
  const response = await fetch(url, { credentials: 'omit', cache: 'no-store' });
  if (!response.ok) throw new Error('Download failed (' + response.status + ').');
  const blob = await response.blob();
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
  if (actual !== expectedHash.toLowerCase()) throw new Error('File integrity check failed. The download was not saved.');
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
}

export function UpdateCenter({ open, close }: { open: boolean; close: () => void }) {
  const [channel, setChannel] = useState<UpdateChannel>(currentChannel);
  const [result, setResult] = useState<UpdateCheckResult | null>(null);
  const [status, setStatus] = useState<'idle' | 'checking' | 'ready' | 'error' | 'downloading'>('idle');
  const [message, setMessage] = useState('');
  const manifestUrl = configuredManifest(channel);
  const key = publicKey();
  const configured = !!manifestUrl && !!key;
  const store = useMemo(() => createIndexedDbResourcePackStore(), []);
  const manager = useMemo(() => createUpdateManager({
    manifestUrl,
    publicKeyBase64: key,
    channel,
    currentVersion: studioVersion,
    resourcePackStore: store,
  }), [manifestUrl, key, channel, store]);

  const check = useCallback(async (quiet = false) => {
    if (!configured) {
      setResult(null);
      setStatus('idle');
      setMessage('Private update feed is not configured yet. No network request was made.');
      return;
    }
    setStatus('checking');
    if (!quiet) setMessage('Checking the signed ' + channel + ' update feed…');
    try {
      const next = await manager.checkForUpdates();
      setResult(next);
      setStatus('ready');
      setMessage(next.applicationUpdateAvailable || next.resourcePackUpdateAvailable
        ? 'A verified update is available.'
        : 'You are using the latest published version for this channel.');
    } catch (error) {
      setStatus('error');
      setMessage(error instanceof Error ? error.message : 'Update check failed.');
    }
  }, [channel, configured, manager]);

  useEffect(() => {
    if (!configured) return;
    void check(true);
    const onVisible = () => { if (document.visibilityState === 'visible') void check(true); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [check, configured]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, close]);

  const chooseChannel = (next: UpdateChannel) => {
    setChannel(next);
    try { localStorage.setItem(CHANNEL_KEY, next); } catch { /* channel remains active for this session */ }
    setResult(null);
    setMessage(next === 'preview' ? 'Preview channel selected.' : 'Stable channel selected.');
    setStatus('idle');
  };

  const downloadApp = async (kind: 'android' | 'web') => {
    const artifact = result?.manifest.application[kind];
    if (!artifact) return;
    setStatus('downloading');
    setMessage('Downloading and verifying the ' + kind + ' update…');
    try {
      const extension = kind === 'android' ? 'apk' : 'zip';
      await downloadVerified(artifact.url, artifact.sha256, 'usesuno-mv-studio-' + result!.manifest.application.version + '.' + extension);
      setStatus('ready');
      setMessage(kind === 'android'
        ? 'APK verified and saved. Open it from Downloads and confirm installation in Android.'
        : 'Web bundle verified and saved. It is not activated automatically; PWA activation is a separate stage.');
    } catch (error) {
      setStatus('error');
      setMessage(error instanceof Error ? error.message : 'Download failed.');
    }
  };

  const installPack = async () => {
    if (!result?.manifest.resourcePack) return;
    setStatus('downloading');
    setMessage('Downloading, verifying and activating the resource pack…');
    try {
      const version = await manager.downloadAndActivateResourcePack(result.manifest);
      setStatus('ready');
      setMessage('Resource pack ' + version + ' is active. Your project files were not changed.');
    } catch (error) {
      setStatus('error');
      setMessage(error instanceof Error ? error.message : 'Resource pack update failed.');
    }
  };

  if (!open) return null;
  return <div className="update-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
    <section className="update-panel" role="dialog" aria-modal="true" aria-labelledby="update-title">
      <div className="update-heading"><div><span className="update-eyebrow">USESUNO MV STUDIO</span><h2 id="update-title">Updates</h2></div><button aria-label="Close updates" onClick={close}><X size={17}/></button></div>
      <p className="update-intro">Check signed app releases and safely manage downloadable resource packs.</p>
      <div className="update-channel"><span>Release channel</span><div><button className={channel === 'stable' ? 'selected' : ''} onClick={() => chooseChannel('stable')}>Stable</button><button className={channel === 'preview' ? 'selected' : ''} onClick={() => chooseChannel('preview')}>Preview</button></div></div>
      <div className="update-version"><span>Installed version</span><strong>{studioVersion}</strong></div>
      {!configured && <div className="update-not-configured"><strong>Private feed not configured</strong><p>Automatic checks are ready, but the owner must add the signed manifest URL and public verification key to the release build. This installation will not contact an example or placeholder server.</p></div>}
      <div className="update-status" role="status"><ShieldCheck size={17}/><span>{message || (configured ? 'Ready to check for updates.' : 'Waiting for private update feed configuration.')}</span></div>
      {result && <div className="update-results">
        <div className="update-result-row"><span>Application</span><strong>{result.applicationUpdateAvailable ? 'v' + result.manifest.application.version + ' available' : 'Up to date'}</strong></div>
        {result.manifest.application.releaseNotes.map((note, index) => <p className="update-release-note" key={index}>• {note}</p>)}
        {result.applicationUpdateAvailable && <div className="update-downloads">
          {result.manifest.application.android && <button onClick={() => void downloadApp('android')}><Download size={14}/> Download Android APK</button>}
          {result.manifest.application.web && <button onClick={() => void downloadApp('web')}><Download size={14}/> Download web bundle</button>}
        </div>}
        {result.manifest.resourcePack && <div className="update-result-row"><span>Resource pack</span><strong>{result.resourcePackUpdateAvailable ? 'v' + result.manifest.resourcePack.version + ' available' : 'Up to date'}</strong></div>}
        {result.resourcePackUpdateAvailable && <button className="update-primary" onClick={() => void installPack()} disabled={status === 'downloading'}><Download size={14}/> Download and activate pack</button>}
      </div>}
      <div className="update-actions"><button onClick={() => void check()} disabled={status === 'checking' || status === 'downloading'}><RefreshCw size={14} className={status === 'checking' ? 'update-spin' : ''}/> Check now</button><button onClick={close}>Done</button></div>
      <p className="update-footnote">APK installation always requires Android confirmation. Web bundle activation will be handled in the separate PWA stage.</p>
    </section>
  </div>;
}
