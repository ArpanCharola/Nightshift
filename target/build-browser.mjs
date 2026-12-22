/* eslint import/no-extraneous-dependencies: 0 */
import fs from 'fs';
import path from 'path';
import { rollup } from 'rollup';
import { babel } from '@rollup/plugin-babel';
import babelPresetEnv from '@babel/preset-env';
import babelPresetTs from '@babel/preset-typescript';
import pkg from "./package.json" with { type: "json" };

// Rollup only tries .js on extensionless imports; also try .ts so converted files bundle.
const resolveTs = {
  name: 'resolve-ts',
  resolveId(source, importer) {
    if (!importer || !source.startsWith('.')) return null;
    const base = path.resolve(path.dirname(importer), source);
    for (const candidate of [`${base}.ts`, path.join(base, 'index.ts')]) {
      if (fs.existsSync(candidate)) return candidate;
    }
    return null;
  },
};

rollup({
  input: fs.existsSync('src/index.ts') ? 'src/index.ts' : 'src/index.js',
  plugins: [
    resolveTs,
    babel({
      presets: [
        babelPresetTs,
        [babelPresetEnv, {
          modules: false,
          targets: {
            node: '0.10',
            ie: '11'
          }
        }],
      ],
      extensions: ['.js', '.ts'],
      babelHelpers: 'bundled',
      babelrc: false,
    }),
  ],
})
  .then((bundle) =>
    bundle.write({
      file: 'validator.js',
      format: 'umd',
      name: pkg.name,
      banner: `/*!\n${String(fs.readFileSync('./LICENSE'))
        .trim()
        .split('\n')
        .map((l) => ` * ${l}`)
        .join('\n')}\n */`,
    })
  )
  .catch((e) => {
    process.stderr.write(`${e.message}\n`);
    process.exit(1);
  });
