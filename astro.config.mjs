import { defineConfig } from 'astro/config'
import react from '@astrojs/react'
import sitemap from '@astrojs/sitemap'
import tailwindcss from '@tailwindcss/vite'
import { EXAMPLE_QUERIES } from './src/afford/examples.ts'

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
  integrations: [
    react(),
    sitemap({
      // The shell is a template for the /afford function, not a page; the examples are the only /afford URLs worth indexing.
      filter: (page) => !page.endsWith('/afford-shell'),
      customPages: EXAMPLE_QUERIES.map((query) => `https://affordzip.com/afford?${query}`),
    }),
  ],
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
