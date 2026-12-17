import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: { proxy: { '/api': 'http://127.0.0.1:8000' } },
  preview: { proxy: { '/api': 'http://127.0.0.1:8000' } },
  build: {
    rollupOptions: {
      input: {
        delhi: new URL('./index.html', import.meta.url).pathname,
        maharashtra: new URL('./maharashtra.html', import.meta.url).pathname,
      },
    },
  },
});
