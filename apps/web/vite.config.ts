import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

/**
 * Injects <link rel="preload"> for the above-the-fold Latin font files so text
 * renders in the final face without waiting for the CSS -> font request chain.
 */
function preloadCriticalFonts(patterns: RegExp[]): Plugin {
  return {
    name: 'preload-critical-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        if (!ctx.bundle) return [];
        return Object.keys(ctx.bundle)
          .filter((file) => patterns.some((re) => re.test(file)))
          .map((file) => ({
            tag: 'link',
            attrs: { rel: 'preload', href: `/${file}`, as: 'font', type: 'font/woff2', crossorigin: '' },
            injectTo: 'head' as const
          }));
      }
    }
  };
}

export default defineConfig({
  plugins: [
    react(),
    preloadCriticalFonts([/chivo-latin-wght-normal-[\w-]+\.woff2$/]),
    VitePWA({
      registerType: 'autoUpdate',
      injectRegister: 'script-defer',
      // Keep the hand-written site.webmanifest in /public
      manifest: false,
      workbox: {
        // App shell + hashed assets precached: repeat visits load instantly and work offline
        globPatterns: ['**/*.{js,css,html,svg,woff2,webp,txt,webmanifest}'],
        // Only Latin subsets are needed for the shell; others load on demand
        globIgnores: ['**/*-vietnamese-*', '**/*-cyrillic*', '**/*-greek*'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/api/'),
            handler: 'NetworkFirst',
            options: {
              cacheName: 'api',
              networkTimeoutSeconds: 4,
              expiration: { maxEntries: 50, maxAgeSeconds: 60 * 60 * 24 }
            }
          },
          {
            urlPattern: ({ request }) => request.destination === 'font' || request.destination === 'image',
            handler: 'CacheFirst',
            options: {
              cacheName: 'static-media',
              expiration: { maxEntries: 60, maxAgeSeconds: 60 * 60 * 24 * 365 }
            }
          }
        ]
      }
    })
  ],
  build: {
    target: 'es2022',
    cssCodeSplit: true,
    reportCompressedSize: true,
    rollupOptions: {
      output: {
        // React rarely changes: a separate long-cached chunk survives app redeploys
        manualChunks(id) {
          if (/[\\/]node_modules[\\/].*[\\/](react|react-dom|scheduler)[\\/]/.test(id)) return 'react';
          if (id.includes('lucide-react')) return 'icons';
        }
      }
    }
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true
      }
    }
  }
});
