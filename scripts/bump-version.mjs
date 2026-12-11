// Change le numéro de version de l'app avant une publication :
// les utilisateurs verront « Nouvelle version disponible ».
import fs from 'node:fs';
const v = new Date().toISOString().replace(/\D/g, '').slice(0, 12);
const edit = (file, re, rep) => {
  const s = fs.readFileSync(file, 'utf8');
  if (!re.test(s)) throw new Error(`Motif introuvable dans ${file}`);
  fs.writeFileSync(file, s.replace(re, rep));
};
edit('docs/js/app.js', /const APP_VERSION = '[^']*';/, `const APP_VERSION = '${v}';`);
edit('docs/sw.js', /const CACHE = 'globetrotter-[^']*';/, `const CACHE = 'globetrotter-${v}';`);
fs.writeFileSync('docs/version.json', `{ "version": "${v}" }\n`);
console.log('Nouvelle version :', v);
