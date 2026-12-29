import { glob, mkdir, readFile, writeFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join } from 'node:path';
import { format, resolveConfig } from 'prettier';

const source = join(import.meta.dirname, 'index/src');
const output = join(import.meta.dirname, 'index/public/js');
const options = await resolveConfig(source);

// Preserve native modules, comments and lazy imports. Reformat to remove
// the padding left by type erasure and keep the original transfer sizes.
for await (const file of glob('**/*.ts', {
  cwd: source,
  exclude: ['vendor/**', '**/*.d.ts'],
})) {
  const code = await readFile(join(source, file), 'utf8');
  const js = stripTypeScriptTypes(code);
  const target = join(output, file.replace(/\.ts$/, '.js'));
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, await format(js, { ...options, parser: 'babel' }));
}
