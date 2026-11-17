import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * The dev server runs on 5174 rather than Vite's default 5173, because the
 * backend's CORS_ORIGINS already lists 5173 for other tooling. `strictPort`
 * makes a clash fail loudly instead of silently moving to another port that
 * the backend would then reject.
 */
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    sourcemap: false,
  },
});
