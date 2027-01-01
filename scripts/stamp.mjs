// 配信ファイルの内容からsw.jsのVERSIONを作る。変わらないと利用者の端末に更新が届かない。
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
export const readSw = () => readFileSync(new URL('sw.js', root), 'utf8');
export const assets = sw =>
  [...sw.match(/const ASSETS = \[([\s\S]*?)\]/)[1].matchAll(/'([^']+)'/g)].map(m => m[1]);

export function expectedVersion(sw = readSw()) {
  const hash = createHash('sha256');
  for (const a of assets(sw)) hash.update(readFileSync(new URL(a === './' ? 'index.html' : a, root)));
  return hash.digest('hex').slice(0, 12);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const version = expectedVersion();
  writeFileSync(new URL('sw.js', root), readSw().replace(/const VERSION = '.*?'/, `const VERSION = '${version}'`));
  console.log(`VERSION = ${version}`);
}
