import nextVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";
import storybook from "eslint-plugin-storybook";
import { globalIgnores } from "eslint/config";

// Size, complexity, console and unused-code rules. They are errors, but every
// violation that existed when they were added is frozen per file and per rule
// in eslint-suppressions.json (ESLint bulk suppressions). A file fails when its
// count for a rule rises above the frozen count. See docs/wiki/10-testing.md.
const TEST_FILES = [
  "**/*.test.{ts,tsx,js,mjs}",
  "**/*.spec.{ts,tsx,js,mjs}",
  "**/__tests__/**",
  "src/test/**",
  "e2e/**",
  "e2e-*/**",
];
const STORY_FILES = ["**/*.stories.{ts,tsx}"];
const SCRIPT_FILES = ["scripts/**", ".agents/**"];
const CONFIG_FILES = [
  "*.config.{ts,mjs,js,cjs}",
  "relay/*.config.{ts,mjs,js}",
  "config/**",
  ".storybook/**",
];
const GENERATED_FILES = ["**/*.generated.*"];
// eslint-plugin-import comes with eslint-config-next, which registers it as
// `import`. Reuse that instance rather than depending on the package directly.
const importPlugin = nextVitals.find((config) => config.plugins?.import)
  ?.plugins.import;
if (!importPlugin) {
  throw new Error("eslint-config-next no longer registers eslint-plugin-import");
}
// Import boundaries resolve paths from the repository root, wherever ESLint
// runs from.
const REPO_ROOT = import.meta.dirname;
// Generic building blocks under src/components/ui. The other ui/ folders
// (appearance, calendar, campaign, character, encounter, game, notes-module)
// are domain components and may read stores.
const DESIGN_SYSTEM_PRIMITIVES = [
  "./src/components/ui/feedback",
  "./src/components/ui/forms",
  "./src/components/ui/foundations",
  "./src/components/ui/icons",
  "./src/components/ui/layout",
  "./src/components/ui/primitives",
  "./src/components/ui/utils",
  "./src/components/ui/*.{ts,tsx}",
];

const qualityRules = {
  "max-lines": [
    "error",
    { max: 400, skipBlankLines: true, skipComments: true },
  ],
  "max-lines-per-function": [
    "error",
    { max: 120, skipBlankLines: true, skipComments: true },
  ],
  complexity: ["error", 15],
  "max-depth": ["error", 4],
  "max-params": ["error", 4],
  // Code logs failures with console.error (API route catch blocks, sync and
  // storage failures) and degraded paths with console.warn. console.log and
  // the rest are debugging output.
  "no-console": ["error", { allow: ["warn", "error"] }],
  "@typescript-eslint/no-unused-vars": [
    "error",
    { enableAutofixRemoval: { imports: true } },
  ],
};

const eslintConfig = [
  ...nextVitals,
  ...nextTypescript,
  ...storybook.configs["flat/recommended"],
  {
    // Keep the Next 15 lint baseline. React Hooks 7 adds compiler-oriented
    // rules that are useful for an opt-in migration but unrelated to linting
    // this existing application during the security upgrade.
    rules: {
      "react-hooks/config": "off",
      "react-hooks/error-boundaries": "off",
      "react-hooks/gating": "off",
      "react-hooks/globals": "off",
      "react-hooks/immutability": "off",
      "react-hooks/incompatible-library": "off",
      "react-hooks/preserve-manual-memoization": "off",
      "react-hooks/purity": "off",
      "react-hooks/refs": "off",
      "react-hooks/set-state-in-effect": "off",
      "react-hooks/set-state-in-render": "off",
      "react-hooks/static-components": "off",
      "react-hooks/unsupported-syntax": "off",
      "react-hooks/use-memo": "off",
      "react-hooks/void-use-memo": "off",
    },
  },
  {
    // Native confirm/alert/prompt are replaced by the shared in-app dialog
    // (confirmDialog, alertDialog, promptDialog in
    // src/components/ui/feedback/confirm-dialog).
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-alert": "error",
    },
  },
  {
    files: ["**/*.{js,jsx,mjs,cjs,ts,tsx}"],
    rules: qualityRules,
  },
  {
    files: ["**/*.tsx"],
    rules: {
      "max-lines-per-function": [
        "error",
        { max: 200, skipBlankLines: true, skipComments: true },
      ],
    },
  },
  {
    // Tests: a long test file is normal, and describe() callbacks hold the
    // whole file, so the per-function limit does not apply.
    files: TEST_FILES,
    rules: {
      "max-lines": [
        "error",
        { max: 1000, skipBlankLines: true, skipComments: true },
      ],
      "max-lines-per-function": "off",
    },
  },
  {
    // Stories hold many variants of one component.
    files: STORY_FILES,
    rules: {
      "max-lines": [
        "error",
        { max: 600, skipBlankLines: true, skipComments: true },
      ],
    },
  },
  {
    // Command-line scripts print to the terminal.
    files: SCRIPT_FILES,
    rules: {
      "max-lines": [
        "error",
        { max: 600, skipBlankLines: true, skipComments: true },
      ],
      "max-lines-per-function": [
        "error",
        { max: 200, skipBlankLines: true, skipComments: true },
      ],
      "no-console": "off",
    },
  },
  {
    // Tool configuration is one exported object or factory.
    files: CONFIG_FILES,
    rules: {
      "max-lines-per-function": "off",
      "no-console": "off",
    },
  },
  {
    // Regenerated wholesale by the Supabase CLI (npm run db:types).
    files: GENERATED_FILES,
    rules: {
      "max-lines": "off",
      "max-lines-per-function": "off",
      complexity: "off",
      "max-depth": "off",
      "max-params": "off",
    },
  },
  {
    // Import boundaries between src/ layers. The rule resolves each import
    // (alias, relative, `import type`, `export from`, dynamic import() and
    // require()) to a file, so every spelling of a path is caught. Tests and
    // stories may cross these layers. See docs/wiki/10-testing.md.
    files: ["src/**/*.{ts,tsx,js,jsx,mjs}"],
    ignores: [...TEST_FILES, ...STORY_FILES],
    rules: {
      "import/no-restricted-paths": [
        "error",
        {
          basePath: REPO_ROOT,
          zones: [
            {
              target: ["./src/utils", "./src/types"],
              from: ["./src/store", "./src/components", "./src/hooks"],
              message:
                "Utils and types stay free of stores, components and hooks: move the shared code into src/utils, src/types or src/lib, or have the caller pass the value in.",
            },
            {
              target: "./src/lib",
              from: "./src/components",
              message:
                "Lib holds non-React logic: move the shared code into src/lib or src/utils, or have the component pass it in.",
            },
            {
              target: DESIGN_SYSTEM_PRIMITIVES,
              from: "./src/store",
              message:
                "Design-system primitives take data through props: read the store in the domain component that renders this one.",
            },
          ],
        },
      ],
    },
  },
  {
    // The FieldNotes prototype is reachable only through its own route. A
    // separate rule name keeps its frozen counts apart from the layer rules
    // above, and it applies to tests too.
    files: ["**/*.{ts,tsx,js,jsx,mjs,cjs}"],
    ignores: ["src/prototypes/**", "src/app/prototype/**"],
    plugins: { "prototype-boundary": importPlugin },
    rules: {
      "prototype-boundary/no-restricted-paths": [
        "error",
        {
          basePath: REPO_ROOT,
          zones: [
            {
              target: ".",
              from: "./src/prototypes",
              message:
                "Prototype code is not part of the app: copy what you need into src/ outside src/prototypes.",
            },
          ],
        },
      ],
    },
  },
  globalIgnores([
    "storybook-static/**",
    "claude_design/**",
  ]),
];

export default eslintConfig;
