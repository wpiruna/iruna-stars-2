/** Downloads the original recordings again (Internet Archive, public domain): only to rebuild the bank. */
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const folder = join(dirname(fileURLToPath(import.meta.url)), 'originales');
/** Collection → how each file begins, and the name it gets here. */
const WANTED = {
  aporee_67254_77805: ['2504140121'],
  aporee_14938_17409: ['basen'],
  Red_Library_Crowds_Applause: ['R02-08', 'R07-29'],
  Red_Library_Crowds_Sports: ['R07-03', 'R07-05'],
  Red_Library_Crowds_Indoor_2: ['R07-04', 'R07-11', 'R07-20', 'R08-54', 'R27-20'],
  SSE_Library_CROWDS: ['REACTION/CRWDReac_Crowd reactions', 'SPORT/CRWDSprt_Football cheers', 'CHILDREN/CRWDChld_Kids react to baseball'],
  Red_Library_Water_1: ['R23-10', 'R23-15'],
  Red_Library_Water_2: ['R23-25', 'R23-45'],
  SSE_Library_WATER: ['SPLASH/WATRSplsh_Swimming in pool'],
};
mkdirSync(folder, { recursive: true });
for (const [collection, starts] of Object.entries(WANTED)) {
  const { files } = await (await fetch(`https://archive.org/metadata/${collection}`)).json();
  for (const start of starts) {
    const file = files.find((f) => f.name.startsWith(start) && f.name.toLowerCase().endsWith('.mp3'));
    if (!file) throw new Error(`${collection}: no encuentro «${start}»`);
    const to = join(folder, `${file.name.split('/').at(-1).slice(0, -4).replace(/[^A-Za-z0-9_-]+/g, '_').slice(0, 48)}.mp3`);
    if (existsSync(to)) continue;
    const answer = await fetch(`https://archive.org/download/${collection}/${file.name.split('/').map(encodeURIComponent).join('/')}`);
    if (!answer.ok) throw new Error(`${file.name}: ${answer.status}`);
    writeFileSync(to, Buffer.from(await answer.arrayBuffer()));
    console.log(to);
  }
}
