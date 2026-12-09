import { copyFileSync } from 'node:fs'

import { defineConfig } from 'tsup'

import pkg from './package.json'

export default defineConfig([
  {
    entry: {
      index: 'src/index.ts',
      view: 'src/view/index.ts',
    },
    format: ['esm', 'cjs'],
    dts: {
      resolve: [/^@rastro\/(application|shared|domain)(\/.*)?$/],
      compilerOptions: {
        baseUrl: '.',
        paths: {
          '@rastrokit/application': [
            '../../packages/application/dist/index.d.ts',
          ],
          '@rastrokit/application/*': [
            '../../packages/application/dist/*.d.ts',
          ],
          '@rastrokit/domain': ['../../packages/domain/dist/index.d.ts'],
          '@rastrokit/shared/*': ['../../packages/shared/dist/*/index.d.ts'],
        },
      },
    },
    clean: true,
    sourcemap: true,
    splitting: false,
    tsconfig: './tsconfig.build.json',
    noExternal: [
      '@rastrokit/application',
      '@rastrokit/shared',
      '@rastrokit/domain',
    ],
    define: {
      __SDK_VERSION__: JSON.stringify(pkg.version),
    },
    onSuccess: async () => {
      copyFileSync('src/view/theme.css', 'dist/view-theme.css')
    },
  },
  {
    entry: {
      cli: 'src/cli/index.ts',
    },
    format: ['cjs'],
    banner: {
      js: '#!/usr/bin/env node',
    },
    target: 'node18',
    platform: 'node',
    dts: false,
    sourcemap: true,
    splitting: false,
    tsconfig: './tsconfig.build.json',
    noExternal: [
      '@rastrokit/application',
      '@rastrokit/shared',
      '@rastrokit/domain',
      'commander',
      'inquirer',
      'js-yaml',
      'adm-zip',
      'zod',
    ],
    define: {
      __SDK_VERSION__: JSON.stringify(pkg.version),
    },
  },
])
