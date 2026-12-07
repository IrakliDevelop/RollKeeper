import { globalIgnores } from 'eslint/config';

import baseConfig from './eslint.config.mjs';

// Type-aware lint (npm run lint:types, its own CI job). These rules need the
// TypeScript program, which is too slow for `npm run lint` and the commit
// hook, so they live here and run separately. Existing violations are frozen
// in eslint-suppressions.types.json; see docs/wiki/10-testing.md.
//
// The base config is reused so ignores and plugins match `npm run lint`
// (eslint-disable comments name rules from those plugins), with every one of
// its rules turned off: this run reports only the rules below.
const baseRulesOff = Object.fromEntries(
  baseConfig
    .flatMap(config => Object.keys(config.rules ?? {}))
    .map(rule => [rule, 'off'])
);

const typeAwareRules = {
  // A promise nobody awaits loses its rejection. Mark an intentional
  // fire-and-forget with `void` after handling the failure inside it.
  '@typescript-eslint/no-floating-promises': [
    'error',
    { ignoreVoid: true, ignoreIIFE: false },
  ],
  // An async function passed as a JSX prop (onClick={async () => ...}) is the
  // normal React pattern (221 sites when this was added), so that sub-check
  // is off. Async callbacks passed to other functions (setTimeout,
  // setInterval, subscriptions), object properties and conditionals are
  // still checked.
  '@typescript-eslint/no-misused-promises': [
    'error',
    { checksVoidReturn: { attributes: false } },
  ],
  '@typescript-eslint/await-thenable': 'error',
  // A switch over a union must name every member, even with a default case,
  // so a new member is caught where it is handled.
  '@typescript-eslint/switch-exhaustiveness-check': [
    'error',
    {
      allowDefaultCaseForExhaustiveSwitch: true,
      considerDefaultExhaustiveForUnions: false,
      requireDefaultForNonUnion: false,
    },
  ],
};

const typesConfig = [
  ...baseConfig,
  {
    // With the base rules off, every eslint-disable comment for them is
    // unused here; `npm run lint` still reports the ones that are.
    linterOptions: { reportUnusedDisableDirectives: 'off' },
    rules: baseRulesOff,
  },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: typeAwareRules,
  },
  // Only TypeScript in the root tsconfig: plain JS has no types to check,
  // relay/ is its own package (own tsconfig and dependencies, own CI job),
  // and .storybook/ is tool config outside the tsconfig.
  globalIgnores([
    '**/*.{js,jsx,mjs,cjs}',
    'relay/**',
    '.storybook/**',
    '**/*.generated.*',
    '**/*.d.ts',
  ]),
];

export default typesConfig;
