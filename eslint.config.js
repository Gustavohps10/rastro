import js from '@eslint/js'
import parser from '@typescript-eslint/parser'
import { defineConfig } from 'eslint/config'
import pluginImport from 'eslint-plugin-import'
import pluginJsxA11y from 'eslint-plugin-jsx-a11y'
import prettier from 'eslint-plugin-prettier'
import pluginReact from 'eslint-plugin-react'
import pluginReactHooks from 'eslint-plugin-react-hooks'
import simpleImportSort from 'eslint-plugin-simple-import-sort'
import pluginUnusedImports from 'eslint-plugin-unused-imports'
import globals from 'globals'

export default defineConfig([
  {
    ignores: [
      '**/node_modules/**',
      '**/.temp/**',
      '**/.temps/**',
      '**/dist/**',
      '**/out/**',
      '**/.next/**',
      '**/.turbo/**',
      '**/test-results*/**',
      '**/playwright-report/**',
      '**/*.d.ts',
      '**/*.js',
      '**/*.cjs',
      '**/*.mjs',
      '.gitignore',
    ],
  },
  {
    files: ['**/*.ts', '**/*.tsx'],
    languageOptions: {
      parser: parser,
      parserOptions: {
        ecmaVersion: 'latest',
        sourceType: 'module',
        ecmaFeatures: { jsx: true },
        tsx: true,
      },
      globals: {
        ...globals.browser,
        ...globals.node,
      },
    },
    plugins: {
      js,
      react: pluginReact,
      'react-hooks': pluginReactHooks,
      import: pluginImport,
      'jsx-a11y': pluginJsxA11y,
      prettier,
      'simple-import-sort': simpleImportSort,
      'unused-imports': pluginUnusedImports,
    },
    settings: {
      react: {
        version: 'detect',
      },
    },
    rules: {
      'react/self-closing-comp': 'error',
      'prettier/prettier': [
        'error',
        {
          printWidth: 80,
          tabWidth: 2,
          singleQuote: true,
          trailingComma: 'all',
          arrowParens: 'always',
          semi: false,
          endOfLine: 'auto',
        },
      ],
      'react/react-in-jsx-scope': 'off',
      'react/prop-types': 'off',
      'jsx-a11y/alt-text': [
        'warn',
        {
          elements: ['img'],
          img: ['Image'],
        },
      ],
      'jsx-a11y/aria-props': 'warn',
      'jsx-a11y/aria-proptypes': 'warn',
      'jsx-a11y/aria-unsupported-elements': 'warn',
      'jsx-a11y/role-has-required-aria-props': 'warn',
      'jsx-a11y/role-supports-aria-props': 'warn',
      'react/no-unknown-property': 'error',
      'simple-import-sort/imports': 'error',
      'simple-import-sort/exports': 'error',
      'unused-imports/no-unused-imports': 'error',
      'unused-imports/no-unused-vars': [
        'warn',
        {
          vars: 'all',
          varsIgnorePattern: '^_',
          args: 'after-used',
          argsIgnorePattern: '^_',
        },
      ],
      'no-restricted-syntax': [
        'error',
        {
          selector:
            "CallExpression[callee.type='MemberExpression'][callee.object.type='Identifier'][callee.object.name=/^[A-Z]/][callee.property.name='hydrate']",
          message:
            'Entity.hydrate() is restricted strictly to mappers (packages/application/src/mappers) and repositories (packages/adapters/src/data/repositories).',
        },
        {
          selector: 'FunctionDeclaration[id.name=/^render[A-Z]/]',
          message:
            'Avoid `render*` helper functions returning JSX. Extract a dedicated React component (PascalCase) in its own component/subcomponent file.',
        },
        {
          selector:
            'VariableDeclarator[id.name=/^render[A-Z]/] > ArrowFunctionExpression, VariableDeclarator[id.name=/^render[A-Z]/] > FunctionExpression',
          message:
            'Avoid `render*` helper functions returning JSX. Extract a dedicated React component (PascalCase) in its own component/subcomponent file.',
        },
      ],
    },
  },
  {
    files: [
      'src/packages/application/src/mappers/**/*.ts',
      'src/packages/adapters/src/data/repositories/**/*.ts',
      '**/*.spec.ts',
      '**/*.spec.tsx',
      '**/*.test.ts',
      '**/*.test.tsx',
      '**/test-support/**/*.ts',
      '**/e2e/**/*.ts',
    ],
    rules: {
      'no-restricted-syntax': 'off',
    },
  },
])
