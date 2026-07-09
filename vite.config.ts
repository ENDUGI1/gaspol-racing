import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['og.png', 'icon-192.png', 'icon-512.png'],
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
        // Bundle utama besar (WASM Rapier di-inline) — naikkan batas cache
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      },
    }),
  ],
});
