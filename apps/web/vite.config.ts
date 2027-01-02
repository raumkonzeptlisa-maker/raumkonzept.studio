import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

/** Im Browser liegen App und Server unter derselben Adresse. Ohne Server bleibt die App nutzbar. */
const proxy = { '/api': `http://127.0.0.1:${process.env.API_PORT ?? 4180}` };

/**
 * Im Browser gelten dieselben Grenzen wie in der Desktop-App: keine fremden Skripte, keine Anfragen
 * an andere Adressen. Nur im fertigen Programm, denn beim Entwickeln lädt Vite auf andere Weise nach.
 */
function contentPolicy(): Plugin {
  const config = new URL('../desktop/src-tauri/tauri.conf.json', import.meta.url);
  const { app } = JSON.parse(readFileSync(config, 'utf8')) as {
    app: { security: { csp: Record<string, string> } };
  };
  const rules = { ...app.security.csp, 'base-uri': "'none'", 'form-action': "'self'" };
  const content = Object.entries(rules)
    .map(([name, value]) => `${name} ${value}`)
    .join('; ');
  const attrs = { 'http-equiv': 'Content-Security-Policy', content };
  return {
    name: 'content-policy',
    apply: 'build',
    transformIndexHtml: () => [{ tag: 'meta', attrs, injectTo: 'head-prepend' }],
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), contentPolicy()],
  resolve: { tsconfigPaths: true },
  server: { proxy },
  preview: { proxy },
  build: { target: 'es2022' },
  // So lädt ein Worker große Leser erst, wenn jemand eine solche Datei öffnet.
  worker: { format: 'es' },
});
