import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      '/ws': {
        target: 'http://backend:3000',
        ws: true,
        changeOrigin: true,
      },
      '/api': {
        target: 'http://backend:3000',
        changeOrigin: true,
      },
    },
  },
});
