import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

const rootDir = dirname(fileURLToPath(import.meta.url));
const manifestPath = resolve(rootDir, 'src/manifest.json');

// Version 1 intentionally accepts Chrome's default extension icon instead of bundling a placeholder asset.
function extensionManifestPlugin(): Plugin {
  return {
    name: 'extension-manifest',
    apply: 'build',
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.json',
        source: readFileSync(manifestPath, 'utf8')
      });
    }
  };
}

export default defineConfig({
  appType: 'custom',
  base: './',
  plugins: [extensionManifestPlugin()],
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    target: 'chrome114',
    rollupOptions: {
      input: {
        popup: resolve(rootDir, 'src/popup/popup.html')
      }
    }
  }
});
