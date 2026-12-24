import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const DAY_S = 24 * 60 * 60;

export default defineConfig({
  build: {
    // Rapier membawa WASM-nya di dalam JS (~2 MB): wajar, dan jarang berubah
    chunkSizeWarningLimit: 2300,
    rollupOptions: {
      output: {
        // Library dipisah dari kode game: rilis baru tidak memaksa pemain mengunduh ulang semuanya
        manualChunks: { three: ['three'], rapier: ['@dimforge/rapier3d-compat'] },
      },
    },
  },
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Gaspol Racing',
        short_name: 'Gaspol',
        description: 'Game balap mobil 3D di browser — main langsung, gratis!',
        theme_color: '#0d1b2a',
        background_color: '#0d1b2a',
        display: 'fullscreen',
        orientation: 'landscape',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        // Model 3D ikut disimpan supaya game benar-benar bisa dimainkan offline
        globPatterns: ['**/*.{js,css,html,glb,obj,mtl}', 'icon-*.png'],
        runtimeCaching: [
          {
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\//,
            handler: 'CacheFirst',
            options: {
              cacheName: 'fonts',
              expiration: { maxEntries: 20, maxAgeSeconds: 365 * DAY_S },
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
    }),
  ],
});
