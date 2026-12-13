import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// `vite build --mode artifact` (npm run build:artifact): ukázková verze pro artefakt na claude.ai –
// relativní cesty, bez service workeru, výstup do dist-artifact/ (VITE_ARTIFACT=1 z .env.artifact).
export default defineConfig(({ mode }) => ({
  base: mode === 'artifact' ? './' : '/',
  plugins: [
    react(),
    VitePWA({
      disable: mode === 'artifact',
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Úkoly – osobní asistent',
        short_name: 'Úkoly',
        description: 'ToDo list a osobní asistent propojený s Google Kalendářem',
        lang: 'cs',
        start_url: '/',
        display: 'standalone',
        background_color: '#f6f7fb',
        theme_color: '#4f46e5',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
        // Android: "Sdílet" → Úkoly (odkaz nebo text z jiné aplikace)
        share_target: {
          action: '/',
          method: 'GET',
          params: { title: 'share_title', text: 'share_text', url: 'share_url' },
        },
        shortcuts: [
          { name: 'Nový úkol hlasem', short_name: 'Hlasem', url: '/?voice=1' },
          { name: 'Nový úkol', short_name: 'Nový', url: '/?new=1' },
          { name: 'Pomodoro', short_name: 'Pomodoro', url: '/?view=focus' },
          { name: 'Nákupní seznam', short_name: 'Nákup', url: '/?view=shops' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,webmanifest}'],
        navigateFallback: '/index.html',
      },
    }),
  ],
  // SDK pro Claude je ve zvláštním souboru, který se načítá až při použití asistenta.
  build: { chunkSizeWarningLimit: 700, outDir: mode === 'artifact' ? 'dist-artifact' : 'dist' },
  test: {
    environment: 'node',
  },
}));
