import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'

const STATIC_MODEL_ROUTES = ['dalton', 'thomson', 'rutherford', 'bohr', 'quantum'] as const

/**
 * Duplicates the built index.html into each fixed model route directory and 404.html
 * so History-API URLs (without "#") load cleanly with HTTP 200 on refreshes and direct
 * links on GitHub Pages as well as plain static offline servers.
 */
function staticSpaRoutesPlugin(): Plugin {
  return {
    name: 'static-spa-routes',
    apply: 'build',
    enforce: 'post',
    generateBundle: {
      order: 'post',
      handler(_options, bundle) {
        const entry = bundle['index.html']
        if (!entry || entry.type !== 'asset') return
        for (const route of STATIC_MODEL_ROUTES) {
          this.emitFile({
            type: 'asset',
            fileName: `${route}/index.html`,
            source: entry.source,
          })
          this.emitFile({
            type: 'asset',
            fileName: `${route}/detalhes/index.html`,
            source: entry.source,
          })
        }
        this.emitFile({
          type: 'asset',
          fileName: '404.html',
          source: entry.source,
        })
      },
    },
  }
}

export default defineConfig({
  base: '/atoms/',
  plugins: [vue(), staticSpaRoutesPlugin()],
  resolve: {
    tsconfigPaths: true,
  },
})
