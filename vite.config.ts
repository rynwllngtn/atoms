import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  base: '/atoms/',
  plugins: [vue()],
  resolve: {
    tsconfigPaths: true,
  },
})
