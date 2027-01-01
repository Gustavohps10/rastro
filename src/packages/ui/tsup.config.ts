import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

import { cpSync, readdirSync } from 'fs'
import { defineConfig } from 'tsup'

import pkg from './package.json'

const componentEntries = readdirSync('src/components/ui', {
  withFileTypes: true,
})
  .filter(
    (entry) =>
      entry.isFile() &&
      /\.tsx?$/.test(entry.name) &&
      !entry.name.startsWith('index.') &&
      !/\.(spec|test)\./.test(entry.name),
  )
  .map((entry) => `src/components/ui/${entry.name}`)
  .sort()
const allDeps = [
  ...Object.keys(pkg.dependencies),
  ...Object.keys(pkg.peerDependencies),
]

export default defineConfig((options) => ({
  entry: [
    'src/components/index.ts',
    'src/hooks/index.ts',
    'src/lib/index.ts',
    'src/layouts/index.ts',
    'src/providers/index.ts',
    'src/local-runtime/index.ts',
    'src/pages/index.ts',
    'src/pages/activities/index.ts',
    'src/pages/addon-view/index.tsx',
    'src/pages/analytics/index.ts',
    'src/pages/code-review/index.tsx',
    'src/pages/error.tsx',
    'src/pages/metrics.tsx',
    'src/pages/monitoring/index.ts',
    'src/pages/not-found.tsx',
    'src/pages/notes.tsx',
    'src/pages/punch/index.ts',
    'src/pages/quality.tsx',
    'src/pages/time-entries/index.ts',
    'src/pages/widgets/index.ts',
    'src/pages/workspace-entry.tsx',
    'src/pages/workspace-settings.tsx',
    'src/assets/index.ts',
    'src/styles/globals.css',
    'src/lib/utils.ts',
    ...componentEntries,
  ],
  format: ['esm'],
  dts: false,
  clean: !options.watch,
  splitting: true,
  // The extra Rollup pass strips client boundaries; esbuild handles tree shaking.
  treeshake: false,
  minify: false,

  banner: {
    js: '"use client";',
  },
  onSuccess: async () => {
    cpSync('src/assets', 'dist/ui', { recursive: true })
    if (options.watch)
      execFileSync(
        process.execPath,
        [
          fileURLToPath(import.meta.resolve('tsx/cli')),
          'scripts/build-declarations.ts',
        ],
        { stdio: 'inherit' },
      )
  },

  esbuildOptions(options) {
    options.jsx = 'automatic'
    options.treeShaking = true
    return options
  },

  external: [
    ...allDeps,
    'react',
    'react-dom',
    'react/jsx-runtime',
    'react/jsx-dev-runtime',
    /^@radix-ui\//,
    /^@dnd-kit\//,
    /^@atlaskit\//,
    /^@tanstack\//,
    /^@tiptap\//,
    /^@hookform\//,
    /^@maskito\//,
    /^@faker-js\//,
    /^@xyflow\//,
    /^nuqs\//,
    /^rxdb\//,
    /^date-fns\//,
    /^zustand\//,
    /^react-icons\//,
    /^@rastro\//,
  ],

  loader: {
    '.css': 'copy',
    '.png': 'copy',
    '.svg': 'copy',
    '.jpg': 'copy',
    '.jpeg': 'copy',
    '.gif': 'copy',
  },

  tsconfig: './tsconfig.build.json',
}))
