import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA, type ManifestOptions } from 'vite-plugin-pwa'

const base = process.env.VITE_BASE_URL || '/'

// Home-screen shortcuts. The app reads ?action= once the user is signed in
// (src/utils/shareIntent.ts). *_localized is honoured by Chrome/Edge 148+;
// other browsers show the Slovak default.
const shortcuts = [
  {
    name: 'Pridať výdavok',
    name_localized: { cs: 'Přidat výdaj', en: 'Add expense', pl: 'Dodaj wydatek', hu: 'Kiadás hozzáadása' },
    url: `${base}?action=add-expense`,
    icons: [{ src: 'pwa-96x96.png', sizes: '96x96', type: 'image/png' }],
  },
  {
    name: 'Pridať príjem',
    name_localized: { cs: 'Přidat příjem', en: 'Add income', pl: 'Dodaj przychód', hu: 'Bevétel hozzáadása' },
    url: `${base}?action=add-income`,
    icons: [{ src: 'pwa-96x96.png', sizes: '96x96', type: 'image/png' }],
  },
  {
    name: 'Ročný prehľad',
    name_localized: { cs: 'Roční přehled', en: 'Yearly overview', pl: 'Przegląd roczny', hu: 'Éves áttekintés' },
    url: `${base}?action=annual`,
    icons: [{ src: 'pwa-96x96.png', sizes: '96x96', type: 'image/png' }],
  },
] as unknown as ManifestOptions['shortcuts']

// Share sheet target: text/links become a prefilled expense, a camt.053 XML
// opens the import. The POST is answered by public/share-target-sw.js inside
// the service worker, so the shared data never reaches the server.
const share_target = {
  action: `${base}share-target`,
  method: 'POST',
  enctype: 'multipart/form-data',
  params: {
    title: 'title',
    text: 'text',
    url: 'url',
    files: [{ name: 'file', accept: ['application/xml', 'text/xml', '.xml'] }],
  },
} as unknown as ManifestOptions['share_target']

// https://vite.dev/config/
export default defineConfig({
  base,
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      // Registered from PWAUpdateBanner via virtual:pwa-register/react; never inject an inline script.
      injectRegister: false,
      strategies: 'generateSW',
      manifest: {
        name: 'Finvu',
        short_name: 'Finvu',
        description: 'Financie pod kontrolou',
        theme_color: '#000D19',
        background_color: '#000D19',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: 'https://finvu.pedani.eu/',
        lang: 'sk',
        categories: ['finance'],
        icons: [
          { src: 'pwa-72x72.png', sizes: '72x72', type: 'image/png' },
          { src: 'pwa-96x96.png', sizes: '96x96', type: 'image/png' },
          { src: 'pwa-128x128.png', sizes: '128x128', type: 'image/png' },
          { src: 'pwa-144x144.png', sizes: '144x144', type: 'image/png' },
          { src: 'pwa-152x152.png', sizes: '152x152', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-384x384.png', sizes: '384x384', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        shortcuts,
        share_target,
      },
      workbox: {
        cleanupOutdatedCaches: true,
        // Registers the share-target POST handler ahead of workbox's routes.
        // notification-click-sw.js opens the app on a notification tap.
        importScripts: ['share-target-sw.js', 'notification-click-sw.js'],
        // NOTE: with registerType: 'prompt' the SW must stay in the "waiting" state
        // until the user clicks "Aktualizovať". Setting skipWaiting/clientsClaim here
        // makes the SW self-activate immediately and omits the SKIP_WAITING message
        // listener, so the prompt's updateServiceWorker(true) → messageSkipWaiting()
        // has nothing to talk to and the page never reloads. Leave them off.
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        // Export/import libraries (xlsx, jsPDF and its helpers, pdf.js, the PDF
        // font) are big and only loaded when the user exports or imports a file.
        // They are left out of the install-time precache and cached on first use
        // by the lazy-chunks rule below, so the app shell still works offline.
        globIgnores: [
          '**/xlsx-*.js',
          '**/pdf-*.js',
          '**/jspdf*.js',
          '**/html2canvas-*.js',
          '**/index.es-*.js',
          '**/purify.es-*.js',
          '**/pdfFont-*.js',
          '**/papaparse*.js',
          '**/assets/*.woff2',
        ],
        // index.html loads /theme-init.js?v=N; match it to the precached file offline.
        ignoreURLParametersMatching: [/^utm_/, /^fbclid$/, /^v$/],
        runtimeCaching: [
          {
            // Hashed file names never change content, so cache-first is safe.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/assets\/[^/]+\.m?js$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'lazy-chunks',
              expiration: { maxEntries: 40, maxAgeSeconds: 60 * 60 * 24 * 60 },
              cacheableResponse: { statuses: [200] },
            },
          },
          {
            // Self-hosted fonts (src/fonts.css): only the subsets a page actually
            // uses are fetched, so they are cached on first use, not precached.
            urlPattern: ({ url, sameOrigin }) => sameOrigin && /\/assets\/[^/]+\.woff2$/.test(url.pathname),
            handler: 'CacheFirst',
            options: {
              cacheName: 'fonts',
              expiration: { maxEntries: 30, maxAgeSeconds: 60 * 60 * 24 * 365 },
              cacheableResponse: { statuses: [200] },
            },
          },
        ],
      },
    }),
  ],
})
