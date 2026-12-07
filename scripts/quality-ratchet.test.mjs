import assert from 'node:assert/strict';
import test from 'node:test';

import {
  assessFormatBaseline,
  assessLintBaseline,
  eslintArguments,
  findStaleSuppressions,
  LINT_PROFILES,
} from './quality-ratchet.mjs';

test('lint baseline allows the existing warning count and any improvement', () => {
  assert.deepEqual(assessLintBaseline({ errors: 0, warnings: 69 }, 69), {
    ok: true,
    message: 'ESLint warnings: 69/69 allowed',
  });
  assert.equal(assessLintBaseline({ errors: 0, warnings: 68 }, 69).ok, true);
});

test('lint baseline rejects errors and warning regressions', () => {
  assert.equal(assessLintBaseline({ errors: 1, warnings: 0 }, 69).ok, false);
  assert.equal(assessLintBaseline({ errors: 0, warnings: 70 }, 69).ok, false);
});

test('format baseline allows the existing file count and rejects regressions', () => {
  assert.deepEqual(assessFormatBaseline(273, 273), {
    ok: true,
    message: 'Prettier deviations: 273/273 allowed',
  });
  assert.equal(assessFormatBaseline(272, 273).ok, true);
  assert.equal(assessFormatBaseline(274, 273).ok, false);
});

test('lint baseline rejects suppressions that are no longer needed', () => {
  const assessment = assessLintBaseline(
    {
      errors: 0,
      warnings: 0,
      staleSuppressions: [{ file: 'src/a.ts', rule: 'complexity', unused: 1 }],
    },
    69
  );
  assert.equal(assessment.ok, false);
  assert.match(assessment.message, /npm run lint:prune/);
  assert.match(assessment.message, /src\/a\.ts complexity \(1 unused\)/);
});

test('type-aware lint names its own suppressions file and prune command', () => {
  const assessment = assessLintBaseline(
    {
      errors: 0,
      warnings: 0,
      staleSuppressions: [
        {
          file: 'src/a.ts',
          rule: '@typescript-eslint/no-floating-promises',
          unused: 1,
        },
      ],
    },
    LINT_PROFILES['lint:types'].allowedWarnings,
    LINT_PROFILES['lint:types']
  );
  assert.equal(assessment.ok, false);
  assert.match(assessment.message, /`npm run lint:types:prune`/);
  assert.match(assessment.message, /eslint-suppressions\.types\.json/);
  assert.match(
    assessment.message,
    /src\/a\.ts @typescript-eslint\/no-floating-promises \(1 unused\)/
  );
});

test('type-aware lint allows no warnings', () => {
  const { allowedWarnings } = LINT_PROFILES['lint:types'];
  assert.equal(
    assessLintBaseline({ errors: 0, warnings: 0 }, allowedWarnings).ok,
    true
  );
  assert.equal(
    assessLintBaseline({ errors: 0, warnings: 1 }, allowedWarnings).ok,
    false
  );
});

test('each lint profile runs ESLint with its own config and suppressions file', () => {
  assert.deepEqual(eslintArguments(LINT_PROFILES.lint), [
    '.',
    '--suppressions-location',
    'eslint-suppressions.json',
    '--format',
    'json',
    '--pass-on-unpruned-suppressions',
  ]);
  assert.deepEqual(eslintArguments(LINT_PROFILES['lint:types']), [
    '.',
    '--config',
    'eslint.types.config.mjs',
    '--suppressions-location',
    'eslint-suppressions.types.json',
    '--format',
    'json',
    '--pass-on-unpruned-suppressions',
  ]);
  assert.notEqual(
    LINT_PROFILES.lint.suppressionsFile,
    LINT_PROFILES['lint:types'].suppressionsFile
  );
});

const fileSuppressed = ruleId => ({
  severity: 2,
  ruleId,
  suppressions: [{ kind: 'file', justification: '' }],
});

test('stale suppressions compare frozen counts per file and rule', () => {
  const results = [
    {
      filePath: '/repo/src/a.ts',
      messages: [],
      suppressedMessages: [
        fileSuppressed('complexity'),
        fileSuppressed('complexity'),
      ],
    },
    {
      filePath: '/repo/src/b.ts',
      messages: [{ severity: 2, ruleId: 'max-params' }],
      suppressedMessages: [
        // An eslint-disable comment is not a bulk suppression.
        {
          severity: 2,
          ruleId: 'no-console',
          suppressions: [{ kind: 'directive', justification: '' }],
        },
      ],
    },
  ];
  const suppressions = {
    'src/a.ts': { complexity: { count: 3 } },
    'src/b.ts': { 'max-params': { count: 1 }, 'no-console': { count: 1 } },
    // Not linted (deleted or ignored): ESLint does not report it either.
    'src/deleted.ts': { complexity: { count: 1 } },
  };

  assert.deepEqual(findStaleSuppressions(results, suppressions, '/repo'), [
    { file: 'src/a.ts', rule: 'complexity', unused: 1 },
    { file: 'src/b.ts', rule: 'no-console', unused: 1 },
  ]);
});

test('no stale suppressions when every frozen count is still used', () => {
  const results = [
    {
      filePath: '/repo/src/a.ts',
      messages: [],
      suppressedMessages: [fileSuppressed('complexity')],
    },
  ];
  const suppressions = { 'src/a.ts': { complexity: { count: 1 } } };

  assert.deepEqual(findStaleSuppressions(results, suppressions, '/repo'), []);
});
