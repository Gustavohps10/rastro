import image from '@rollup/plugin-image'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import { resolve } from 'path'
import { viteStaticCopy } from 'vite-plugin-static-copy'

import uiPackage from '../../packages/ui/package.json'

const uiSubpaths = Object.keys(uiPackage.exports).map(
  (subpath) => `@rastrokit/ui/${subpath.slice(2)}`,
)

export default defineConfig({
  main: {
    plugins: [
      externalizeDepsPlugin(),
      viteStaticCopy({
        targets: [
          {
            src: 'native-prebuilds/*',
            dest: 'native-prebuilds',
          },
        ],
      }),
    ],
    resolve: {
      alias: {
        '@rastrokit/IoC': resolve(__dirname, '../../packages/IoC.ts'),
        '@': resolve(__dirname, 'src'),
      },
    },
    build: {
      rollupOptions: {
        input: 'src/main/index.ts',
        onwarn(warning, warn) {
          if (warning.code === 'INVALID_ANNOTATION') return

          warn(warning)
        },
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src'),
      },
    },
    build: {
      rollupOptions: {
        input: 'src/preload/index.ts',
        onwarn(warning, warn) {
          if (warning.code === 'INVALID_ANNOTATION') return

          warn(warning)
        },
      },
    },
  },
  renderer: {
    root: 'src/renderer',
    resolve: {
      alias: {
        '@': resolve(__dirname, 'src'),
      },
      dedupe: [
        'react',
        'react-dom',
        'react-router',
        'react-router-dom',
        'nuqs',
      ],
    },
    optimizeDeps: {
      exclude: ['@rastrokit/ui', ...uiSubpaths],
    },
    plugins: [react(), tailwindcss(), image()],
    build: {
      sourcemap: false,
      rollupOptions: {
        input: resolve(__dirname, 'src/renderer/index.html'),
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/@xyflow/')) return 'vendor-xyflow'
            if (
              id.includes('node_modules/recharts') ||
              id.includes('node_modules/d3-')
            )
              return 'vendor-charts'
            if (id.includes('node_modules/@tanstack/')) return 'vendor-tanstack'
            if (id.includes('node_modules/@dnd-kit/')) return 'vendor-dnd'
            return undefined
          },
        },
        onwarn(warning, warn) {
          if (warning.code === 'INVALID_ANNOTATION') return

          warn(warning)
        },
      },
    },
  },
})
