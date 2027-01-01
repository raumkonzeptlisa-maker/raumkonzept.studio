import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** Im Browser liegen App und Server unter derselben Adresse. Ohne Server bleibt die App nutzbar. */
const proxy = { '/api': `http://127.0.0.1:${process.env.API_PORT ?? 4180}` };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { tsconfigPaths: true },
  server: { proxy },
  preview: { proxy },
  build: { target: 'es2022' },
});
