import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';
import { defineConfig, transformWithOxc, type Plugin } from 'vite';
// @ts-ignore Original ZIP local middleware is an unmodified ESM .mjs file.
import { placeApiPlugin } from './server/vitePlaceApi.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const maplibreSrc = /node_modules[\\/]maplibre-gl[\\/]src[\\/].*\.ts$/;

// MapLibre's typed arrays assign views from the base constructor. Those assignments
// only survive when class fields are not redefined afterwards.
function maplibreSourcePlugin(): Plugin {
  return {
    name: 'maplibre-source',
    enforce: 'pre',
    async transform(code, id) {
      const filepath = id.split('?')[0];
      if (!maplibreSrc.test(filepath)) return;
      const result = await transformWithOxc(code, filepath, {
        lang: 'ts',
        target: 'es2022',
        assumptions: { setPublicClassFields: true },
        typescript: { removeClassFieldsWithoutInitializer: true },
      });
      return { code: result.code, map: result.map, moduleType: 'js' };
    },
  };
}

export default defineConfig(() => {
  return {
    plugins: [maplibreSourcePlugin(), react(), tailwindcss(), placeApiPlugin()],
    oxc: {
      exclude: /node_modules[\\/]maplibre-gl[\\/]/,
    },
    resolve: {
      alias: [
        { find: '@', replacement: path.resolve(__dirname, './src') },
        // Package exports only the prebundled 1 MB file, which cannot be split under 500 kB.
        { find: /^maplibre-gl$/, replacement: path.resolve(__dirname, './node_modules/maplibre-gl/src/index.ts') },
      ],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
    build: {
      rolldownOptions: {
        output: {
          // MapLibre's source graph is cyclic; keep module init order after the size split.
          strictExecutionOrder: true,
          codeSplitting: {
            groups: [
              {
                name: 'react-dom',
                test: /node_modules[\\/](react-dom|scheduler)[\\/]/,
                priority: 40,
              },
              {
                name: 'react',
                test: /node_modules[\\/]react[\\/]/,
                priority: 35,
              },
              {
                name: 'motion',
                test: /node_modules[\\/](motion|framer-motion|motion-dom|motion-utils)[\\/]/,
                priority: 30,
              },
              {
                name: 'supabase',
                test: /node_modules[\\/](@supabase|iceberg-js|phoenix)[\\/]/,
                priority: 30,
              },
              {
                name: 'i18n',
                test: /node_modules[\\/](i18next|react-i18next|use-sync-external-store)[\\/]/,
                priority: 25,
              },
              {
                name: 'maplibre',
                test: /node_modules[\\/]maplibre-gl[\\/]/,
                priority: 25,
                maxSize: 450 * 1024,
              },
            ],
          },
        },
      },
    },
  };
});
