import assert from 'node:assert/strict';
import test from 'node:test';

import {
  assessFormat,
  assessLint,
  eslintArguments,
  findStaleSuppressions,
  LINT_PROFILES,
} from './quality-ratchet.mjs';

test('lint passes with no errors and no warnings', () => {
  assert.deepEqual(assessLint({ errors: 0, warnings: 0 }), {
    ok: true,
    message: 'ESLint errors: 0; warnings: 0',
  });
});

test('lint rejects any error or warning', () => {
  assert.equal(assessLint({ errors: 1, warnings: 0 }).ok, false);
  assert.deepEqual(assessLint({ errors: 0, warnings: 1 }), {
    ok: false,
    message: 'ESLint errors: 0; warnings: 1',
  });
});

test('format passes when every file is formatted', () => {
  assert.deepEqual(assessFormat([]), {
    ok: true,
    message: 'Prettier: all files formatted',
  });
});

test('format rejects any unformatted file and names it', () => {
  const assessment = assessFormat(['src/a.ts']);
  assert.equal(assessment.ok, false);
  assert.match(assessment.message, /1 unformatted file/);
  assert.match(assessment.message, /npx prettier --write/);
  assert.match(assessment.message, /\n {2}src\/a\.ts$/);
});

test('lint rejects suppressions that are no longer needed', () => {
  const assessment = assessLint({
    errors: 0,
    warnings: 0,
    staleSuppressions: [{ file: 'src/a.ts', rule: 'complexity', unused: 1 }],
  });
  assert.equal(assessment.ok, false);
  assert.match(assessment.message, /npm run lint:prune/);
  assert.match(assessment.message, /src\/a\.ts complexity \(1 unused\)/);
});

test('type-aware lint names its own suppressions file and prune command', () => {
  const assessment = assessLint(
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
  assert.equal(
    assessLint({ errors: 0, warnings: 1 }, LINT_PROFILES['lint:types']).ok,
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
