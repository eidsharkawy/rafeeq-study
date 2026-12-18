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
      // New React Compiler rules in eslint-config-next 16 flag pre-existing
      // patterns across the app. Recounted in Wonder audit round 2
      // (2026-12-18): 151 warnings — set-state-in-effect 99, refs 27,
      // purity 20, preserve-manual-memoization 5. None of these is a
      // mechanical fix (each site needs per-component judgement about
      // effect timing/refs), so they stay visible as warnings for a
      // dedicated refactor; do not mass-rewrite them inside other work.
      // Lint errors remain 0.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
    },
  },
];

export default eslintConfig;
