import { defineConfig } from 'vite'
import type { Plugin } from 'vite'
import react from '@vitejs/plugin-react'

function offlinePrecachePlugin(): Plugin {
  return {
    name: "offline-precache-manifest",
    apply: "build",
    generateBundle(_options, bundle) {
      const assets = Object.keys(bundle)
        .filter((fileName) => fileName.startsWith("assets/"))
        .map((fileName) => `/${fileName}`);
      this.emitFile({
        type: "asset",
        fileName: "precache-manifest.json",
        source: JSON.stringify(assets),
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), offlinePrecachePlugin()],
})
