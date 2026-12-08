import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { defineConfig } from 'vitest/config';

import { storybookTest } from '@storybook/addon-vitest/vitest-plugin';

import { playwright } from '@vitest/browser-playwright';

const dirname =
  typeof __dirname !== 'undefined'
    ? __dirname
    : path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        esbuild: {
          jsx: 'automatic',
        },
        test: {
          name: 'unit',
          environment: 'jsdom',
          // Node 26's experimental global localStorage shadows jsdom's Storage
          // implementation unless it is disabled for the test workers.
          execArgv: ['--no-experimental-webstorage'],
          include: ['src/**/*.test.{ts,tsx}'],
          setupFiles: ['src/test/setup.ts'],
        },
        resolve: {
          alias: {
            '@': path.join(dirname, 'src'),
            // Next.js resolves `import 'server-only'` to its bundled copy; the
            // unit project runs server modules directly, so use the no-op build.
            'server-only': path.join(
              dirname,
              'node_modules/next/dist/compiled/server-only/empty.js'
            ),
          },
        },
      },
      {
        extends: true,
        plugins: [
          storybookTest({ configDir: path.join(dirname, '.storybook') }),
        ],
        test: {
          name: 'storybook',
          browser: {
            enabled: true,
            headless: true,
            provider: playwright({}),
            instances: [{ browser: 'chromium' }],
          },
          setupFiles: ['.storybook/vitest.setup.ts'],
        },
      },
    ],
  },
});
