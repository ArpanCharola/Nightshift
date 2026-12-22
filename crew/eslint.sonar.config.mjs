// Local SonarJS rules (eslint-plugin-sonarjs) for the original .js and the converted .ts. Run from the repo root.
import sonarjs from "eslint-plugin-sonarjs";
import tseslint from "typescript-eslint";

const files = ["**/*.ts", "**/*.js"];

export default [
  { files, languageOptions: { parser: tseslint.parser, sourceType: "module" } },
  { ...sonarjs.configs.recommended, files }
];
