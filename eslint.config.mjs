import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Avviso di prestazioni del React Compiler sul pattern "carica dati in
      // useEffect" usato in diverse pagine client: non è un errore di
      // correttezza. Resta visibile come warning finché le pagine non
      // vengono migrate (server component o useSyncExternalStore).
      "react-hooks/set-state-in-effect": "warn",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // App Expo: ha il suo lint (cd mobile && npx expo lint)
    "mobile/**",
  ]),
]);

export default eslintConfig;
