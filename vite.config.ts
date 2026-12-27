import { defineConfig } from 'vitest/config';
import { loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { complianceArtifacts } from './scripts/compliance';


function pwaServiceWorker(): Plugin {
  return {
    name: 'usesuno-pwa-service-worker',
    generateBundle(_options, bundle) {
      const files = Object.keys(bundle).filter(file => /\.(?:js|css|html|svg|png|jpe?g|webp|webmanifest|woff2?)$/i.test(file));
      const buildId = (process.env.VITE_BUILD_ID || process.env.GITHUB_SHA?.slice(0, 12) || Date.now().toString(36)).replace(/[^a-zA-Z0-9-]/g, '');
      const cacheName = 'usesuno-studio-' + buildId;
      const navigationAliases = files.filter(file => /\.html$/i.test(file)).map(file => file.toLowerCase() === 'index.html' ? '/' : '/' + file.replace(/\.html$/i, ''));
      const precacheUrls = Array.from(new Set(['/', '/index.html', '/favicon.svg', '/manifest.webmanifest', '/ee-icon-192.png', '/ee-icon-512.png', ...navigationAliases, ...files.map(file => '/' + file)]));
      const source = [
        "const CACHE_PREFIX = 'usesuno-studio-';",
        "const CACHE_NAME = " + JSON.stringify(cacheName) + ";",
        "const PRECACHE_URLS = " + JSON.stringify(precacheUrls) + ";",
        "self.addEventListener('install', event => {",
        "  event.waitUntil(caches.open(CACHE_NAME).then(cache => cache.addAll(PRECACHE_URLS)));",
        "});",
        "self.addEventListener('activate', event => {",
        "  event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME).map(key => caches.delete(key)))).then(() => self.clients.claim()));",
        "});",
        "self.addEventListener('message', event => {",
        "  if (event.data && event.data.type === 'SKIP_WAITING') void self.skipWaiting();",
        "});",
        "self.addEventListener('fetch', event => {",
        "  const request = event.request;",
        "  if (request.method !== 'GET') return;",
        "  const url = new URL(request.url);",
        "  if (url.origin !== self.location.origin) return;",
        "  if (request.mode === 'navigate') {",
        "    event.respondWith(fetch(request).then(async response => {",
        "      if (response.ok) await caches.open(CACHE_NAME).then(cache => cache.put(url.pathname, response.clone()));",
        "      return response;",
        "    }).catch(async () => (await caches.match(url.pathname)) || (url.pathname === '/' ? (await caches.match('/index.html')) || Response.error() : Response.error())));",
        "    return;",
        "  }",
        "  if (PRECACHE_URLS.includes(url.pathname)) {",
        "    event.respondWith(caches.match(request).then(hit => hit || fetch(request).then(response => {",
        "      if (response.ok) { const copy = response.clone(); void caches.open(CACHE_NAME).then(cache => cache.put(request, copy)); }",
        "      return response;",
        "    })));",
        "  }",
        "});",
      ].join('\n');
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

// Folia is built as an isolated document, preserving its viewport and utility CSS.
export default defineConfig(({ mode = 'development' }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const gaId = (env.VITE_GA_MEASUREMENT_ID || env.GA_MEASUREMENT_ID || env.VITE_GA4_ID || env.GA_ID || '').trim();
  const clarityId = (env.VITE_CLARITY_PROJECT_ID || env.CLARITY_PROJECT_ID || env.VITE_CLARITY_ID || env.CLARITY_ID || '').trim();
  const previewParent = (env.MV_PREVIEW_PARENT_ORIGIN || '').trim();
  if (previewParent && (!URL.canParse(previewParent) || new URL(previewParent).protocol !== 'https:' || new URL(previewParent).origin !== previewParent)) {
    throw new Error('MV_PREVIEW_PARENT_ORIGIN must be an HTTPS origin without a path.');
  }
  const ancestors = previewParent ? `'self' ${previewParent}` : "'self'";

  return {
    define: {
      __GA_MEASUREMENT_ID__: JSON.stringify(gaId),
      __CLARITY_PROJECT_ID__: JSON.stringify(clarityId),
    },
    plugins: [react(), tailwindcss(), complianceArtifacts(), pwaServiceWorker(), {
      name: 'promotion-preview-frame-policy',
      generateBundle() {
        // Pages redirects .html URLs to their extensionless paths.
        const routes = ['/promotion-preview', '/promotion-preview.html', '/folia', '/folia.html'];
        const source = routes.map(route => `${route}\n  Content-Security-Policy: frame-ancestors ${ancestors}\n`).join('');
        this.emitFile({ type: 'asset', fileName: '_headers', source });
      },
    }],
    worker: { format: 'es' },
    build: {
      rollupOptions: {
        input: { main: 'index.html', folia: 'folia.html', timestamp: 'timestamp.html', promotionPreview: 'promotion-preview.html' },
        output: {
          manualChunks: id => id.includes('/node_modules/three/') ? 'three' : id.includes('/node_modules/pixi.js/') ? 'pixi' : undefined,
        },
      },
    },
    test: {
      include: ['tests/**/*.test.ts'],
    },
  };
});
