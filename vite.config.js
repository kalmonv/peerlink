import { defineConfig } from 'vite';
import { resolve } from 'path';
import { nodePolyfills } from 'vite-plugin-node-polyfills';

// Builds separados por --mode (veja o script "build" no package.json):
//   browser → dist/browser.js         (ESM, dependências embutidas + polyfills)
//   iife    → dist/peerlink.iife.js   (<script>, global window.Peerlink)
//   node    → dist/node.js + node.cjs (ESM + CJS, dependências externas, sem polyfills)

const browserPolyfills = () => nodePolyfills({
  include: ['events', 'buffer', 'stream', 'util', 'process'],
  globals: { Buffer: true, global: true, process: true },
});

// Tracker WebSocket local para o dev server (npm run testweb): os testes de
// browser não dependem de trackers públicos. Só roda no `vite` (serve), nunca no build.
const TRACKER_PORT = Number(process.env.PEERLINK_TRACKER_PORT) || 8000;

const localTracker = () => ({
  name: 'peerlink-local-tracker',
  apply: 'serve',
  async configureServer(server) {
    const { Server } = await import('bittorrent-tracker');
    const logger = server.config.logger;
    const tracker = new Server({ http: false, udp: false, ws: true, stats: false });
    tracker.on('error', (err) => {
      if (err.code === 'EADDRINUSE') {
        // ex.: `npm run tracker` já está rodando: a página usa esse mesmo.
        logger.warn(`[peerlink] porta ${TRACKER_PORT} em uso; usando o tracker que já está nela`);
      } else {
        logger.warn(`[peerlink] tracker: ${err.message}`);
      }
    });
    tracker.on('warning', (err) => logger.warn(`[peerlink] tracker: ${err.message}`));
    tracker.listen(TRACKER_PORT, () => {
      logger.info(`  ➜  Tracker: ws://localhost:${TRACKER_PORT}`);
    });
    server.httpServer?.once('close', () => tracker.close());
  },
  // test/browser.html usa a porta configurada como tracker padrão.
  // 'pre': antes de o Vite extrair os <script type="module"> inline.
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => html.replaceAll('__PEERLINK_TRACKER_PORT__', String(TRACKER_PORT)),
  },
});

const nodeExternal = (id) =>
  id.startsWith('node:') ||
  ['bittorrent-tracker', '@noble/hashes', '@noble/ciphers', '@roamhq/wrtc', 'ws', 'simple-peer'].some(
    (dep) => id === dep || id.startsWith(dep + '/')
  );

export default defineConfig(({ mode }) => {
  // vitest roda em Node: nada de polyfills de browser.
  if (mode === 'test') return {};

  if (mode === 'node') {
    return {
      build: {
        outDir: 'dist',
        emptyOutDir: false,
        target: 'node18',
        minify: false,
        lib: {
          entry: resolve(__dirname, 'src/node.js'),
          formats: ['es', 'cjs'],
          fileName: (format) => (format === 'es' ? 'node.js' : 'node.cjs'),
        },
        rollupOptions: {
          external: nodeExternal,
          output: { exports: 'named' },
        },
      },
    };
  }

  if (mode === 'iife') {
    return {
      plugins: [browserPolyfills()],
      build: {
        outDir: 'dist',
        emptyOutDir: false,
        lib: {
          entry: resolve(__dirname, 'src/browser.iife.js'),
          name: 'Peerlink',
          formats: ['iife'],
          fileName: () => 'peerlink.iife.js',
        },
      },
    };
  }

  // Padrão (mode "browser", "production" ou dev server): build ESM do browser.
  // No dev server (npm run testweb) também sobe o tracker local e abre o teste.
  return {
    plugins: [browserPolyfills(), localTracker()],
    server: {
      open: '/test/browser.html',
      host: true
    },
    build: {
      outDir: 'dist',
      emptyOutDir: false, // o build limpa dist/ antes (package.json): um modo sozinho não apaga os outros
      // Sem minificar: o bundler de quem usa já minifica, e com nomes estáveis o
      // diff de dist/browser.js mostra só o que mudou (minificado, cada símbolo
      // novo renomeava todos os seguintes). O IIFE, para <script>, continua minificado.
      minify: false,
      lib: {
        entry: resolve(__dirname, 'src/browser.js'),
        formats: ['es'],
        fileName: () => 'browser.js',
      },
    },
  };
});
