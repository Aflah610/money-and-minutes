import { resolve } from 'node:path';
import { defineConfig } from 'vite';

// Two pages: the sales site (/) and the app itself (/app/).
export default defineConfig({
  build: {
    rollupOptions: {
      input: {
        site: resolve(import.meta.dirname, 'index.html'),
        app: resolve(import.meta.dirname, 'app/index.html'),
      },
    },
  },
});
