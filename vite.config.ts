import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

function devSecretKeyPlugin(): Plugin {
  return {
    name: 'dev-secret-key',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__dev/secret-key', (_req, res) => {
        const secretPath = path.resolve(process.cwd(), 'secret.txt');
        try {
          if (fs.existsSync(secretPath)) {
            const key = fs.readFileSync(secretPath, 'utf-8').trim();
            if (key) {
              res.statusCode = 200;
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ available: true, key }));
              return;
            }
          }
        } catch {
          // Fall through to unavailable response
        }
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ available: false, key: null }));
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), devSecretKeyPlugin()],
  optimizeDeps: {
    exclude: ['flashraw'],
  },
  worker: {
    format: 'es',
  },
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
  },
  preview: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'credentialless',
    },
  },
});
