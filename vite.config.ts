import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'client', 'src'),
      '@shared': path.resolve(__dirname, 'shared'),
      '@assets': path.resolve(__dirname, 'attached_assets'),
    },
  },
  root: path.resolve(__dirname, 'client'),
  // Build-time prerendering (scripts/prerender.mjs) imports the SSR bundle in
  // plain Node. Bundling every dependency avoids CommonJS/ESM import errors
  // from packages such as react-helmet-async. The browser build is unaffected.
  ssr: {
    noExternal: true,
  },
  build: {
    outDir: path.resolve(__dirname, 'dist/public'),
    emptyOutDir: true,
  },
  server: {
    host: true,
    port: 5000,
    strictPort: true,
    fs: {
      strict: true,
      deny: ['**/.*'],
    },
  },
});
