/**
 * Applis natives : la carte des voies (data/rail.pmtiles, lue par morceaux sur le site) est découpée en
 * fichiers de taille fixe (data/rail/NNN.bin + meta.json), lus en entier par l'appli (src/lib/data.ts,
 * ChunkedSource). Le serveur local de Capacitor sous Android ne fait pas correctement les lectures partielles.
 *
 *   node scripts/carte-natif.mjs dist-natif
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dist = process.argv[2] ?? 'dist-natif';
const CHUNK = 256 * 1024;
const source = join(dist, 'data', 'rail.pmtiles');
const out = join(dist, 'data', 'rail');

const buf = readFileSync(source);
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const n = Math.ceil(buf.length / CHUNK);
for (let i = 0; i < n; i++) writeFileSync(join(out, `${String(i).padStart(3, '0')}.bin`), buf.subarray(i * CHUNK, (i + 1) * CHUNK));
writeFileSync(join(out, 'meta.json'), JSON.stringify({ size: buf.length, chunk: CHUNK, ext: 'bin', b64: false }));
// Le fichier entier ne sert plus dans l'appli : 37 Mo de moins.
rmSync(source);
console.log(`Carte des voies : ${n} morceaux de ${CHUNK / 1024} Ko dans ${out}`);
