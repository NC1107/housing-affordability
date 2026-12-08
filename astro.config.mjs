import { defineConfig } from 'astro/config'
import react from '@astrojs/react'
import sitemap from '@astrojs/sitemap'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  site: 'https://affordzip.com',
  output: 'static',
  trailingSlash: 'never',
  compressHTML: false,
  security: {
    csp: {
      // Cloudflare Pages injects its cookieless Web Analytics beacon into every page.
      scriptDirective: { resources: ["'self'", 'https://static.cloudflareinsights.com'] },
    },
  },
  markdown: { syntaxHighlight: 'prism' },
  build: { format: 'file' },
  integrations: [react(), sitemap()],
  vite: {
    plugins: [tailwindcss()],
    build: {
      // maplibre-gl is about 1 MB minified and loads only on the tool page.
      chunkSizeWarningLimit: 1200,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/maplibre-gl')) return 'maplibre'
          },
        },
      },
    },
  },
})
