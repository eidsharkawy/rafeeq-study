import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: ["next-env.d.ts", ".next/**", "node_modules/**"],
  },
  {
    rules: {
      "@next/next/no-img-element": "off",
      // React Compiler rules in eslint-config-next 16. Wonder audit
      // round 3 (2026-12-18) refactored all 152 flagged sites for real
      // (set-state-in-effect 99, refs 27, purity 20,
      // preserve-manual-memoization 5, exhaustive-deps 1) — no disables,
      // no behavior changes intended — so the four rules are now errors
      // to keep new violations out. Lint errors remain 0.
      "react-hooks/set-state-in-effect": "error",
      "react-hooks/refs": "error",
      "react-hooks/purity": "error",
      "react-hooks/preserve-manual-memoization": "error",
    },
  },
];

export default eslintConfig;
