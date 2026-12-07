import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { ESLint } from 'eslint';

const ESLINT_WARNING_BASELINE = 69;
const SUPPRESSIONS_FILE = 'eslint-suppressions.json';
const PRETTIER_DEVIATION_BASELINE = 273;
const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..'
);

export function assessLintBaseline(
  { errors, warnings, staleSuppressions = [] },
  allowedWarnings
) {
  if (errors > 0) {
    return {
      ok: false,
      message: `ESLint errors: ${errors}; warnings: ${warnings}/${allowedWarnings} allowed`,
    };
  }

  if (staleSuppressions.length > 0) {
    const entries = staleSuppressions
      .map(({ file, rule, unused }) => `  ${file} ${rule} (${unused} unused)`)
      .join('\n');
    return {
      ok: false,
      message: `ESLint suppressions no longer needed. Run \`npm run lint:prune\` and commit ${SUPPRESSIONS_FILE}:\n${entries}`,
    };
  }

  return {
    ok: warnings <= allowedWarnings,
    message: `ESLint warnings: ${warnings}/${allowedWarnings} allowed`,
  };
}

export function assessFormatBaseline(deviations, allowedDeviations) {
  return {
    ok: deviations <= allowedDeviations,
    message: `Prettier deviations: ${deviations}/${allowedDeviations} allowed`,
  };
}

/**
 * Lists suppressions whose frozen count is higher than the violations the
 * file still has, counted per file and per rule as ESLint's own
 * SuppressionsService does. Like ESLint, only linted files are compared.
 */
export function findStaleSuppressions(results, suppressions, cwd) {
  const stale = [];

  for (const result of results) {
    const file = path
      .relative(cwd, result.filePath)
      .split(path.sep)
      .join(path.posix.sep);
    const fileSuppressions = suppressions[file];
    if (!fileSuppressions) continue;

    const counts = {};
    const countError = message => {
      if (message.severity === 2 && message.ruleId) {
        counts[message.ruleId] = (counts[message.ruleId] ?? 0) + 1;
      }
    };
    result.messages.forEach(countError);
    (result.suppressedMessages ?? [])
      .filter(message =>
        message.suppressions?.some(suppression => suppression.kind === 'file')
      )
      .forEach(countError);

    for (const [rule, { count }] of Object.entries(fileSuppressions)) {
      const unused = count - (counts[rule] ?? 0);
      if (unused > 0) stale.push({ file, rule, unused });
    }
  }

  return stale;
}

function readSuppressions() {
  const suppressionsPath = path.join(repositoryRoot, SUPPRESSIONS_FILE);
  if (!fs.existsSync(suppressionsPath)) return {};
  return JSON.parse(fs.readFileSync(suppressionsPath, 'utf8'));
}

async function checkLint() {
  // The ESLint CLI applies eslint-suppressions.json; the Node API does not.
  // Unused suppressions are listed by findStaleSuppressions instead of the
  // CLI's unlisted exit code 2.
  const eslintCli = path.join(
    repositoryRoot,
    'node_modules',
    'eslint',
    'bin',
    'eslint.js'
  );
  const result = spawnSync(
    process.execPath,
    [eslintCli, '.', '--format', 'json', '--pass-on-unpruned-suppressions'],
    { cwd: repositoryRoot, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }
  );

  if (result.error || (result.status !== 0 && result.status !== 1)) {
    throw result.error ?? new Error(result.stderr || 'ESLint failed to run');
  }

  const results = JSON.parse(result.stdout);
  const totals = results.reduce(
    (sum, file) => ({
      errors: sum.errors + file.errorCount,
      warnings: sum.warnings + file.warningCount,
    }),
    { errors: 0, warnings: 0 }
  );
  const assessment = assessLintBaseline(
    {
      ...totals,
      staleSuppressions: findStaleSuppressions(
        results,
        readSuppressions(),
        repositoryRoot
      ),
    },
    ESLINT_WARNING_BASELINE
  );

  console.log(assessment.message);
  if (!assessment.ok) {
    const eslint = new ESLint({ cwd: repositoryRoot });
    const formatter = await eslint.loadFormatter('stylish');
    console.error(formatter.format(results));
    process.exitCode = 1;
  }
}

function checkFormat() {
  const prettierCli = path.join(
    repositoryRoot,
    'node_modules',
    'prettier',
    'bin',
    'prettier.cjs'
  );
  const result = spawnSync(
    process.execPath,
    [prettierCli, '--list-different', '.'],
    {
      cwd: repositoryRoot,
      encoding: 'utf8',
    }
  );

  if (result.error || (result.status !== 0 && result.status !== 1)) {
    throw result.error ?? new Error(result.stderr || 'Prettier failed to run');
  }

  const deviations = result.stdout
    .split(/\r?\n/u)
    .map(line => line.trim())
    .filter(Boolean).length;
  const assessment = assessFormatBaseline(
    deviations,
    PRETTIER_DEVIATION_BASELINE
  );

  console.log(assessment.message);
  if (!assessment.ok) {
    console.error(result.stdout.trim());
    process.exitCode = 1;
  }
}

const command = process.argv[2];

if (command === 'lint') {
  await checkLint();
} else if (command === 'format') {
  checkFormat();
} else if (command !== undefined) {
  throw new Error(`Unknown quality ratchet command: ${command}`);
}
