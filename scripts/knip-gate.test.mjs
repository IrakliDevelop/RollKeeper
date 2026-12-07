import assert from 'node:assert/strict';
import test from 'node:test';

import { assessKnipReport, parseKnipReport } from './knip-gate.mjs';

const fileEntry = file => ({
  file,
  files: [{ name: file }],
  dependencies: [],
  devDependencies: [],
  unlisted: [],
  unresolved: [],
  binaries: [],
});

test('parse splits unused files from every other issue type', () => {
  const parsed = parseKnipReport({
    issues: [
      fileEntry('src/b.ts'),
      fileEntry('src/a.ts'),
      {
        file: 'package.json',
        files: [],
        dependencies: [{ name: 'left-pad', line: 3, col: 6 }],
        devDependencies: [{ name: 'old-tool' }],
        binaries: [],
      },
      {
        file: 'src/c.ts',
        files: [],
        unlisted: [{ name: 'lodash' }],
        unresolved: [{ name: './missing' }],
      },
    ],
  });

  assert.deepEqual(parsed.files, ['src/a.ts', 'src/b.ts']);
  assert.deepEqual(parsed.issues, [
    { type: 'dependencies', file: 'package.json', name: 'left-pad' },
    { type: 'devDependencies', file: 'package.json', name: 'old-tool' },
    { type: 'unlisted', file: 'src/c.ts', name: 'lodash' },
    { type: 'unresolved', file: 'src/c.ts', name: './missing' },
  ]);
});

test('parse accepts an empty report', () => {
  assert.deepEqual(parseKnipReport({ issues: [] }), { files: [], issues: [] });
  assert.deepEqual(parseKnipReport({}), { files: [], issues: [] });
});

test('passes when the unused files match the baseline and nothing else is reported', () => {
  const assessment = assessKnipReport(
    { files: ['src/a.ts', 'src/b.ts'], issues: [] },
    ['src/b.ts', 'src/a.ts']
  );
  assert.equal(assessment.ok, true);
  assert.equal(
    assessment.message,
    'knip: 2 unused files (2 in baseline), 0 dependency issues'
  );
});

test('fails on an unused file that is not in the baseline', () => {
  const assessment = assessKnipReport(
    { files: ['src/a.ts', 'src/new.ts'], issues: [] },
    ['src/a.ts']
  );
  assert.equal(assessment.ok, false);
  assert.match(assessment.message, /Unused files not in/);
  assert.match(assessment.message, /\n {2}src\/new\.ts/);
});

test('fails on a baseline entry that is no longer unused', () => {
  const assessment = assessKnipReport({ files: ['src/a.ts'], issues: [] }, [
    'src/a.ts',
    'src/now-imported.ts',
  ]);
  assert.equal(assessment.ok, false);
  assert.match(assessment.message, /no longer unused/);
  assert.match(assessment.message, /npm run knip:baseline/);
  assert.match(assessment.message, /src\/now-imported\.ts/);
});

test('fails on any dependency issue, whatever the files say', () => {
  const assessment = assessKnipReport(
    {
      files: [],
      issues: [{ type: 'unlisted', file: 'src/c.ts', name: 'lodash' }],
    },
    []
  );
  assert.equal(assessment.ok, false);
  assert.match(assessment.message, /1 dependency issues/);
  assert.match(assessment.message, /unlisted: lodash \(src\/c\.ts\)/);
});
