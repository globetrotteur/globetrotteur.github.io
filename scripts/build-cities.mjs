// Génère docs/data/cities.json : pour chaque pays, les villes proposées dans les formulaires.
// Ordre : destinations touristiques de notre base, puis grandes villes par population (GeoNames).
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const all = require('all-the-cities');
const EUROPE = (await import('../docs/js/places-europe.js')).default;
const WORLD = (await import('../docs/js/places-world.js')).default;
const DB = { ...EUROPE, ...WORLD };

const PER_COUNTRY = 30;
// Noms français des villes les plus connues (GeoNames donne surtout les noms anglais).
const FR = {
  London: 'Londres', Edinburgh: 'Édimbourg', Dover: 'Douvres', Canterbury: 'Cantorbéry',
  Lisbon: 'Lisbonne', Seville: 'Séville', Saragossa: 'Saragosse', Zaragoza: 'Saragosse', Cordoba: 'Cordoue', Granada: 'Grenade', Barcelona: 'Barcelone', 'Palma': 'Palma de Majorque',
  Palermo: 'Palerme', Catania: 'Catane', Rome: 'Rome', Venice: 'Venise', Naples: 'Naples', Turin: 'Turin', Genoa: 'Gênes', Bologna: 'Bologne', Padova: 'Padoue', Padua: 'Padoue', Verona: 'Vérone', Siena: 'Sienne', Pisa: 'Pise', Florence: 'Florence', Milan: 'Milan', Syracuse: 'Syracuse', Messina: 'Messine',
  Munich: 'Munich', Cologne: 'Cologne', Frankfurt: 'Francfort', 'Frankfurt am Main': 'Francfort', Hamburg: 'Hambourg', Dresden: 'Dresde', Nuremberg: 'Nuremberg', Aachen: 'Aix-la-Chapelle', Mainz: 'Mayence', Berlin: 'Berlin', Brunswick: 'Brunswick',
  Vienna: 'Vienne', Salzburg: 'Salzbourg', Geneva: 'Genève', Basel: 'Bâle', Bern: 'Berne', Zurich: 'Zurich', Lucerne: 'Lucerne',
  Brussels: 'Bruxelles', Antwerpen: 'Anvers', Antwerp: 'Anvers', Gent: 'Gand', Ghent: 'Gand', Brugge: 'Bruges', Bruges: 'Bruges', Liège: 'Liège', 'The Hague': 'La Haye',
  Copenhagen: 'Copenhague', Gothenburg: 'Göteborg', Reykjavík: 'Reykjavik', Warsaw: 'Varsovie', Krakow: 'Cracovie', Kraków: 'Cracovie', Gdańsk: 'Gdańsk', Wroclaw: 'Wrocław',
  Prague: 'Prague', Budapest: 'Budapest', Bucharest: 'Bucarest', Belgrade: 'Belgrade', Sofia: 'Sofia', Athens: 'Athènes', Thessaloniki: 'Thessalonique', Heraklion: 'Héraklion',
  Moscow: 'Moscou', 'Saint Petersburg': 'Saint-Pétersbourg', Kyiv: 'Kiev', Odesa: 'Odessa', Vilnius: 'Vilnius',
  Istanbul: 'Istanbul', Cairo: 'Le Caire', Alexandria: 'Alexandrie', Luxor: 'Louxor', Aswan: 'Assouan', Algiers: 'Alger', Tangier: 'Tanger', Fes: 'Fès', Meknes: 'Meknès', Marrakesh: 'Marrakech', Casablanca: 'Casablanca', Tunis: 'Tunis',
  'Cape Town': 'Le Cap', Johannesburg: 'Johannesbourg', Jerusalem: 'Jérusalem', Damascus: 'Damas', Beirut: 'Beyrouth', Baghdad: 'Bagdad', Tehran: 'Téhéran', Mecca: 'La Mecque', Medina: 'Médine',
  Beijing: 'Pékin', Guangzhou: 'Canton', Nanjing: 'Nankin', Seoul: 'Séoul', Busan: 'Busan', Mumbai: 'Bombay', 'New Delhi': 'New Delhi', Kolkata: 'Calcutta', Chennai: 'Madras',
  Hanoi: 'Hanoï', 'Ho Chi Minh City': 'Hô Chi Minh-Ville', 'Da Nang': 'Đà Nẵng', Hue: 'Hué', 'Phnom Penh': 'Phnom Penh', Singapore: 'Singapour', 'Kuala Lumpur': 'Kuala Lumpur',
  'Mexico City': 'Mexico', Havana: 'La Havane', 'Guatemala City': 'Guatemala', 'Panama City': 'Panama', 'Kuwait City': 'Koweït', Bogotá: 'Bogota', 'New Orleans': 'La Nouvelle-Orléans', Philadelphia: 'Philadelphie',
  'Québec': 'Québec', 'Quebec': 'Québec', Montreal: 'Montréal', 'São Paulo': 'São Paulo',
};
const clean = (n) => FR[n] || n;

const out = {};
const byCountry = {};
for (const c of all) {
  if (!c.population) continue;
  (byCountry[c.country] ??= []).push(c);
}
const codes = new Set([...Object.keys(byCountry), ...Object.keys(DB)]);
for (const code of codes) {
  const list = [];
  const seen = new Set();
  const add = (n) => { const k = n.toLowerCase(); if (!seen.has(k)) { seen.add(k); list.push(n); } };
  // 1) destinations de la base (on découpe « Tahiti et Moorea », on ignore les zones trop vagues)
  for (const city of DB[code]?.cities || []) {
    if (/\(|^Côte |^Parcs |^Sud |^Île du|^Triangle/.test(city.n)) continue;
    city.n.split(/ et /).forEach((n) => add(n.trim().replace(/^./, (x) => x.toUpperCase())));
  }
  // 2) grandes villes
  (byCountry[code] || []).sort((a, b) => b.population - a.population).slice(0, PER_COUNTRY).forEach((c) => add(clean(c.name)));
  if (list.length) out[code] = list.slice(0, PER_COUNTRY + 8);
}
fs.writeFileSync('docs/data/cities.json', JSON.stringify(out));
console.log(Object.keys(out).length, 'pays,', Object.values(out).reduce((s, l) => s + l.length, 0), 'villes');
console.log('FR', out.FR.slice(0, 12).join(', '));
console.log('JP', out.JP.slice(0, 10).join(', '));
console.log('IT', out.IT.slice(0, 12).join(', '));
console.log('MA', out.MA.slice(0, 10).join(', '));
