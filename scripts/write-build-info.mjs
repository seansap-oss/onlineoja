import { readFile, writeFile } from 'node:fs/promises';

const packageFile = new URL('../package.json', import.meta.url);
const { version } = JSON.parse(await readFile(packageFile, 'utf8'));
const builtAt = new Date().toISOString();

await writeFile(
  new URL('../app/build-info.generated.json', import.meta.url),
  JSON.stringify({ version, builtAt }) + '\n'
);
