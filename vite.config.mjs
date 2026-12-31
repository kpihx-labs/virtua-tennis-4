import { defineConfig } from 'vite';

const privateDirectory = /^\/(?:assets|work|refs|vendor|target|\.git)(?:\/|$)/;
function blockPrivatePaths(server) {
  server.middlewares.use((request, response, next) => {
    let path;
    try {
      const url = new URL(request.url, 'http://localhost');
      path = new URL(decodeURIComponent(url.pathname), 'http://localhost').pathname;
    } catch {
      response.writeHead(400).end();
      return;
    }
    if (privateDirectory.test(path) || path === '/config/pc-runtime.json') {
      response.writeHead(404).end();
      return;
    }
    next();
  });
}

export default defineConfig({
  base: './',
  build: { assetsDir: 'static', chunkSizeWarningLimit: 700 },
  plugins: [{
    name: 'local-private-files',
    configureServer: blockPrivatePaths,
    configurePreviewServer: blockPrivatePaths,
  }],
  server: {
    fs: {
      deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/assets/**', '**/work/**',
        '**/refs/**', '**/vendor/**', '**/target/**', '**/config/pc-runtime.json'],
    },
  },
});
