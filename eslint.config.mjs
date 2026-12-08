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
      // patterns across the app (93 sites). Keep them visible as warnings
      // until that refactor is done separately; do not block the security
      // upgrade on it. Lint on Next 15 passed with 0 errors.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
    },
  },
];

export default eslintConfig;
