import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const countries = require('i18n-iso-countries');
countries.registerLocale(require('i18n-iso-countries/langs/fr.json'));
const { countries: clist } = require('countries-list');
const topo = JSON.parse(fs.readFileSync('node_modules/world-atlas/countries-50m.json', 'utf8'));
const contNames = { AF: 'Afrique', AN: 'Antarctique', AS: 'Asie', EU: 'Europe', NA: 'Amérique du Nord', OC: 'Océanie', SA: 'Amérique du Sud' };
const manual = { 'Kosovo': ['XK', 'Kosovo', 'EU'], 'N. Cyprus': ['CY', null, 'EU'], 'Somaliland': ['SO', null, 'AF'], 'Siachen Glacier': ['IN', null, 'AS'] };
const missing = [];
for (const g of topo.objects.countries.geometries) {
  const name = g.properties.name;
  let a2 = g.id ? countries.numericToAlpha2(g.id) : undefined;
  let fr, cont;
  if (!a2 && manual[name]) [a2, fr, cont] = manual[name];
  if (!a2) { missing.push(name); a2 = 'X_' + name.replace(/\W/g, ''); fr = name; cont = 'AN'; }
  fr = fr || countries.getName(a2, 'fr', { select: 'official' }) && countries.getName(a2, 'fr') || name;
  cont = cont || clist[a2]?.continent || 'AN';
  g.id = a2;
  g.properties = { n: fr, c: cont };
}
topo.objects.countries.geometries = topo.objects.countries.geometries.filter(g => g.id !== 'AQ');
fs.mkdirSync('docs/data', { recursive: true });
fs.writeFileSync('docs/data/world-50m.json', JSON.stringify(topo));
fs.writeFileSync('docs/data/continents.json', JSON.stringify(contNames));
console.log('missing iso:', missing);
