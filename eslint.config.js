import tseslint from "typescript-eslint";

// Results must be the same for everyone (CLAUDE.md, "Same input, same
// result"), so code that produces results can't read the clock, use
// randomness, or sort with locale-dependent comparison.
const determinismRules = {
  "no-restricted-properties": [
    "error",
    {
      object: "Date",
      property: "now",
      message: "Results can't depend on the clock.",
    },
    {
      object: "Math",
      property: "random",
      message: "Results can't depend on randomness.",
    },
    {
      property: "localeCompare",
      message: "Sort with compareCodePoints from src/core/sort.ts.",
    },
  ],
  "no-restricted-syntax": [
    "error",
    {
      selector: "NewExpression[callee.name='Date']",
      message: "Results can't depend on the clock.",
    },
  ],
};

export default [
  {
    ignores: ["dist/**", "node_modules/**", "coverage/**"],
  },

  ...tseslint.configs.recommended,

  {
    files: ["src/**/*.ts", "scripts/**/*.ts"],
    rules: determinismRules,
  },
];
