import { ouvrirScanner, lireImage, produitOFF } from './scan.js';
import { recettesIA, lireTicket, lirePhotos, lireRecette } from './ia.js';
import { creerSync, syncDisponible } from './sync.js';

/* ---------- Données & persistance ---------- */
const CLE = 'menus-foyer-v1';
const VERSION = 36;   // affichée dans Foyer ; même numéro que CACHE dans sw.js
const ING = Object.fromEntries(INGREDIENTS.map(i => [i.id, i]));
const RECETTE = Object.fromEntries(RECETTES.map(r => [r.id, r]));
// Recettes de l'appli + recettes gardées par le foyer (photo ou saisie).
const recette = id => RECETTE[id] || E.recettes.find(r => r.id === id);
const toutesRecettes = () => [...RECETTES, ...E.recettes];
INGREDIENTS.forEach(i => { i.debut = i.debut.map(norm); i._mots = (i.debut.length ? i.mots : [i.nom, ...i.mots]).map(norm); });

const defaut = () => ({
  personnes: [], stock: [], menu: null, coches: {}, extras: [], recettes: [], menusGardes: [],
  lieux: [{ id: 'frigo', nom: 'Frigo', type: 'frais' }, { id: 'congelateur', nom: 'Congélateur', type: 'congel' },
    { id: 'placard', nom: 'Placard', type: 'ambiant' }],
  reglages: { jours: 7, repas: ['soir'], tempsMax: 30, couverts: 0, cleApi: '', quotidien: [], hors: {}, places: {} },
});
let E = charger();
let onglet = 'menus';
let alea = 0;            // hasard des idées (0 = meilleures d'abord)
let ideesIA = null;      // dernières propositions de l'IA
let arretScanner = null;

function charger() {
  try {
    const d = JSON.parse(localStorage.getItem(CLE));
    if (d) return { ...defaut(), ...d, reglages: { ...defaut().reglages, ...d.reglages } };
  } catch { /* stockage indisponible */ }
  return defaut();
}
function sauverLocal() {
  try { localStorage.setItem(CLE, JSON.stringify(E)); } catch { toast('Impossible d\'enregistrer sur cet appareil'); }
}
function sauver() {
  sauverLocal();
  sync?.signaler();
}

/* ---------- Partage familial ---------- */
const COLLECTIONS = { stock: 'stock', personne: 'personnes', extra: 'extras', lieu: 'lieux', recette: 'recettes', menuGarde: 'menusGardes' };
function elementsPartages() {
  const o = {};
  for (const [type, col] of Object.entries(COLLECTIONS)) for (const x of E[col]) o[`${type}:${x.id}`] = x;
  if (E.menu) o.menu = E.menu;
  if (Object.keys(E.coches).length) o.coches = E.coches;
  const { cleApi, ...reglages } = E.reglages;   // la clé API reste sur chaque téléphone
  o.reglages = reglages;
  return o;
}
function appliquerDistant(changements) {
  for (const { cle, donnees } of changements) {
    const [type, id] = cle.split(':');
    const col = COLLECTIONS[type];
    if (col) {
      const i = E[col].findIndex(x => x.id === id);
      if (donnees == null) { if (i >= 0) E[col].splice(i, 1); }
      else if (i >= 0) E[col][i] = donnees; else E[col].push(donnees);
    } else if (cle === 'menu') E.menu = donnees || null;
    else if (cle === 'coches') E.coches = donnees || {};
    else if (cle === 'reglages' && donnees) E.reglages = { ...E.reglages, ...donnees, cleApi: E.reglages.cleApi };
  }
  sauverLocal();
  rendreSiPossible();
}
let etatSync = 'ok';
const sync = syncDisponible() ? creerSync({
  lireLocal: elementsPartages,
  appliquer: appliquerDistant,
  connue: cle => ['menu', 'coches', 'reglages'].includes(cle) || cle.split(':')[0] in COLLECTIONS,
  version: Object.keys(COLLECTIONS).join(','),
  surEtat: e => { const avant = etatSync; etatSync = e; if (avant !== e && onglet === 'foyer') rendreSiPossible(); if (e === 'ok') classerNouveaux(); },
}) : null;

/* ---------- Utilitaires ---------- */
function norm(s) {
  return (s || '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
    .map(w => (w.length > 3 && /[sx]$/.test(w) ? w.slice(0, -1) : w)).join(' ');
}
// Expressions trompeuses retirées avant la détection (« pâte à tartiner » n'est pas des pâtes…)
const FAUX_AMIS = ['lait de toilette', 'eau de javel', 'eau de toilette', 'eau oxygenee', 'chou a la creme', 'filtre a cafe', 'filtres a cafe'];
// « Chips saveur poulet » : le parfum ne compte pas, ce sont des chips.
// De même « maquereaux sauce tomate » ou « raviolis au bœuf ».
const AVANT_TOUT = ['chips', 'raviolis', 'poisson_conserve', 'fruits_sirop'];
// Mots de ticket sans intérêt en début de nom (« filet clémentines », « bio orange »).
const DEBUT_VIDE = /^ ((bio|filet|barquette|sachet|botte|boite|pot|paquet|bouteille|lot|tablette|petit|petite|mini|de|d) )+/;
const SAUCES = ['tomates_concassees', 'sauce_soja', 'pesto'];   // les autres « sauce … » vont dans « sauces »
function detecter(texte) {
  let t = ' ' + norm(texte) + ' ';
  for (const f of FAUX_AMIS) t = t.split(' ' + norm(f) + ' ').join(' ');
  // « Bœuf pour chien » n'est pas pour nous ; la langue de chat, si.
  if (/ (chien|chat|chiot|chaton) /.test(t) && !t.includes(' langue de chat ')) return /^ (os|viande|boeuf|abat|carcasse|poulet|coeur) /.test(t) ? 'animaux_congel' : 'animaux';
  for (const id of AVANT_TOUT) if (ING[id]._mots.some(m => t.includes(' ' + m + ' '))) return id;
  let tete = null, long = 0;
  for (const u of [t, t.replace(DEBUT_VIDE, ' ')]) for (const i of INGREDIENTS) for (const m of i.debut) {
    if (m.length > long && u.startsWith(' ' + m + ' ')) { tete = i.id; long = m.length; }
  }
  if (tete) return tete;
  if (t.startsWith(' sauce ')) return SAUCES.find(id => ING[id]._mots.some(m => t.includes(' ' + m + ' '))) || 'sauces';
  let best = null, len = 0;
  for (const i of INGREDIENTS) for (const m of i._mots) {
    if (m.length > len && t.includes(' ' + m + ' ')) { best = i.id; len = m.length; }
  }
  return best;
}
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 10);
const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const aujourdhui = () => iso(new Date());
function joursAvant(date) {
  const [y, m, d] = date.split('-').map(Number);
  const t = new Date(); t.setHours(0, 0, 0, 0);
  return Math.round((new Date(y, m - 1, d) - t) / 86400000);
}
const minus = s => s.charAt(0).toLowerCase() + s.slice(1);
function liste(noms) {
  if (noms.length <= 1) return noms.join('');
  return noms.slice(0, -1).join(', ') + ' et ' + noms[noms.length - 1];
}
const nbCouverts = () => E.reglages.couverts || E.personnes.length || 2;

function fmtNombre(q) {
  const n = Math.round(q * 100) / 100;
  return { 0.25: '¼', 0.5: '½', 0.75: '¾' }[n] || n.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
}
function fmtQ(q, u) {
  if (q == null) return 'un peu';
  if (u === 'g') return q >= 1000 ? fmtNombre(q / 1000) + ' kg' : Math.round(q) + ' g';
  if (u === 'ml') return q >= 1000 ? fmtNombre(q / 1000) + ' L' : Math.round(q) + ' ml';
  if (u === 'tranche' || u === 'gousse') return fmtNombre(q) + ' ' + u + (q > 1 ? 's' : '');
  return fmtNombre(q);
}
function arrondiAchat(q, u) {
  if (u === 'g' || u === 'ml') return q <= 50 ? Math.ceil(q / 10) * 10 : Math.ceil(q / 50) * 50;
  return Math.ceil(q - 0.01);
}
// Chaque foyer décrit ses endroits ; le type sert aux dates (congélateur) et à l'icône.
const TYPES_LIEU = { frais: { nom: 'Au frais', icone: '🧊' }, congel: { nom: 'Congélateur', icone: '❄️' }, ambiant: { nom: 'Température ambiante', icone: '🗄️' } };
const lieuDe = id => E.lieux.find(l => l.id === id);
const estCongel = id => lieuDe(id)?.type === 'congel';
const nomLieu = id => { const l = lieuDe(id); return l ? `${TYPES_LIEU[l.type]?.icone || '📍'} ${l.nom}` : ''; };
const MOIS_CONGEL = 6;
function plusMois(date, n) {
  const d = date ? new Date(date + 'T12:00') : new Date();
  d.setMonth(d.getMonth() + n);
  return d.toISOString().slice(0, 10);
}
const optionsLieux = (lieu, vide) => `<option value="">${vide}</option>` +
  E.lieux.map(l => `<option value="${l.id}" ${l.id === lieu ? 'selected' : ''}>${esc(nomLieu(l.id))}</option>`).join('');
function badgePeremption(date, lieu) {
  if (!date) return '';
  const j = joursAvant(date);
  // Au congélateur, la date est une estimation de qualité : on ne parle pas de « périmé ».
  if (estCongel(lieu) && j <= 0) return '<span class="badge orange">à finir</span>';
  if (j < 0) return '<span class="badge rouge">périmé</span>';
  if (j === 0) return '<span class="badge rouge">aujourd\'hui</span>';
  if (j <= 3) return `<span class="badge orange">J-${j}</span>`;
  return `<span class="badge">${new Date(date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>`;
}

/* ---------- Produits du quotidien (non suivis) et niveaux ---------- */
// Ce qu'on mange au fil des jours (jambon, yaourts…) n'entre pas dans les réserves : l'appli s'en souvient.
const cleQuotidien = (ing, nom) => ing && !ING[ing]?.vague ? `i:${ing}` : `n:${norm(nom)}`;
const clePlace = (ing, nom) => ing ? `i:${ing}` : `n:${norm(nom)}`;
const estQuotidien = cle => E.reglages.quotidien.some(q => q.cle === cle);
function retenirQuotidien(cle, nom) { if (!estQuotidien(cle)) E.reglages.quotidien.push({ cle, nom }); }
function oublierQuotidien(cle) { E.reglages.quotidien = E.reglages.quotidien.filter(q => q.cle !== cle); }
// Niveau en un geste, sans peser. La quantité suit si elle est connue.
const NIVEAUX = {
  entame: { nom: 'Entamé', icone: '🟢', part: 0.75 },
  moitie: { nom: 'À moitié', icone: '🟡', part: 0.5 },
  presque: { nom: 'Presque fini', icone: '🔴', part: 0.15 },
};
const texteNiveau = s => NIVEAUX[s.niveau] ? `${NIVEAUX[s.niveau].icone} ${minus(NIVEAUX[s.niveau].nom)}` : '';
const boutonsNiveau = s => `<p class="discret">Sans peser, dis où tu en es :</p>
  <div class="niveaux">${Object.entries(NIVEAUX).map(([k, n]) => `<button type="button" class="btn ${s.niveau === k ? 'actif' : ''}"
    data-action="niveau" data-id="${s.id}" data-n="${k}">${n.icone} ${n.nom}</button>`).join('')}
    <button type="button" class="btn" data-action="terminer" data-id="${s.id}">✅ Terminé</button></div>`;
// n = clé de NIVEAUX, ou null pour revenir à « plein ». Renvoie true si ajouté aux courses.
// Sauces au frigo, miel au placard une fois ouverts : noteRangement dit où le produit est passé.
let noteRangement = '';
function poserNiveau(s, n) {
  const entame = ING[s.ing]?.entame;
  noteRangement = '';
  if (n && !s.niveau && entame) {
    // Plusieurs pots : on n'en ouvre qu'un, les autres restent où ils sont.
    if (s.u === 'pièce' && s.q >= 2) {
      const ouvert = { ...s, id: uid(), q: 1 };
      s.q = Math.round((s.q - 1) * 100) / 100;
      E.stock.push(ouvert); s = ouvert;
    }
    const cible = lieuDeType(entame);
    if (cible && cible !== s.lieu && (!lieuDe(s.lieu) || lieuDe(s.lieu).type === 'ambiant')) {
      s.lieuInit = s.lieu || ''; s.lieu = cible; noteRangement = ` · rangé : ${nomLieu(cible)}`;
    }
  }
  if (!n && s.lieuInit != null) { s.lieu = s.lieuInit || undefined; delete s.lieuInit; }
  const aQ = s.q != null && s.q !== '';
  if (!n) {
    if (aQ && s.qInit != null) s.q = s.qInit;
    delete s.niveau; delete s.qInit;
    return false;
  }
  if (aQ) { s.qInit ??= +s.q; s.q = Math.round(s.qInit * NIVEAUX[n].part * 100) / 100; }
  s.niveau = n;
  const encore = entame && E.stock.some(x => x !== s && !x.niveau && norm(x.nom) === norm(s.nom));   // un autre pot attend
  return n === 'presque' && !encore && ajouterCourses(s.nom);
}
const dansCourses = nom => E.extras.some(x => !x.fait && norm(x.nom) === norm(nom));
function ajouterCourses(nom) {
  if (dansCourses(nom)) return false;
  E.extras.push({ id: uid(), nom, fait: false });
  return true;
}

/* ---------- Stock ---------- */
function versUnite(item, ing) {
  if (item.q == null || item.q === '') return null;
  const q = +item.q;
  if (item.u === ing.unite) return q;
  if (['g', 'ml'].includes(item.u) && ['g', 'ml'].includes(ing.unite)) return q;
  return null;
}
function dispo() {
  const m = {};
  for (const s of E.stock) {
    if (!s.ing || !ING[s.ing] || ING[s.ing].cat === 'animaux') continue;
    const d = m[s.ing] ||= { q: 0, inconnu: false, items: [], urgence: Infinity };
    const q = versUnite(s, ING[s.ing]);
    if (q == null) d.inconnu = true; else d.q += q;
    d.items.push(s);
    if (s.peremption) d.urgence = Math.min(d.urgence, joursAvant(s.peremption));
  }
  return m;
}
function deduire(lignes) {
  for (const { i, q } of lignes) {
    if (!q) continue;
    let reste = q;
    const items = E.stock.filter(s => s.ing === i)
      .sort((a, b) => (a.peremption || '9999').localeCompare(b.peremption || '9999'));
    for (const s of items) {
      const v = versUnite(s, ING[i]);
      if (v == null) continue;
      const pris = Math.min(v, reste);
      s.q = Math.round((v - pris) * 100) / 100;
      reste -= pris;
      if (s.q <= 0.01) E.stock = E.stock.filter(x => x !== s);
      if (reste <= 0) break;
    }
  }
}
// Sans endroit choisi : là où le foyer range ce produit d'habitude ; sinon l'épicerie va au placard
// (à défaut, au premier endroit à température ambiante).
// Viande : jamais de place d'office, on demande (frigo ou congélateur) ; sauf si le nom dit « surgelé ».
const EPICERIES = ['epicerie', 'cereales', 'sauce', 'boisson', 'aperitif', 'chips'];
function lieuParDefaut(ing, nom) {
  const i = ING[ing], n = ` ${norm(nom)} `, dit = (...mots) => mots.some(m => n.includes(` ${m} `));
  if (dit('surgele', 'surgelee', 'congele', 'congelee')) return lieuDeType('congel');
  if (i?.cat === 'viande') return undefined;
  const habitude = E.reglages.places?.[clePlace(ing, nom)];
  if (lieuDe(habitude)) return habitude;
  if (dit('frai', 'fraiche')) return lieuDeType('frais');
  const type = i?.lieu || (EPICERIES.includes(i?.type) ? 'placard' : i?.cat === 'fromage' ? 'frais' : null);
  if (!type) return undefined;
  const defaut = lieuDeType(type);
  if (!EPICERIES.includes(i.type)) return defaut;
  return E.stock.find(s => s.ing === ing && !s.niveau && s.lieu !== defaut && lieuDe(s.lieu)?.type === 'ambiant')?.lieu || defaut;
}
// frais, congel, placard, ou reserve (le cellier s'il existe, sinon le placard).
function lieuDeType(type) {
  if (type === 'frais' || type === 'congel') return E.lieux.find(l => l.type === type)?.id;
  const secs = E.lieux.filter(l => l.type === 'ambiant'), nomme = mot => secs.find(l => norm(l.nom).includes(mot));
  return ((type === 'reserve' && nomme('cellier')) || nomme('placard') || secs[0])?.id;
}
// Appelé quand on choisit soi-même un endroit. Le congélateur n'est pas une habitude : on congèle au cas par cas.
function retenirPlace(s) {
  if (s.niveau || ING[s.ing]?.cat === 'viande') return;   // un pot ouvert n'est pas à sa place habituelle
  if (lieuDe(s.lieu) && !estCongel(s.lieu)) (E.reglages.places ||= {})[clePlace(s.ing, s.nom)] = s.lieu;
}
// Produits reconnus depuis peu : on reclasse une seule fois ce qui est déjà en stock (ensuite, les choix faits à la main restent).
const CLASSEMENT = 34;
function classerNouveaux() {
  let ids = NOUVEAUX;   // NOUVEAUX_31 en plus, mais sans toucher à ce qui a été classé à la main
  try {
    const fait = +localStorage.getItem('au-fourneau-classement');
    if (fait >= CLASSEMENT) return;
    if (fait >= 30) ids = [];
    else if (fait >= 26) ids = fait >= 28 ? ['cereales'] : ['aperitif', 'cereales'];   // le reste a déjà été classé
    localStorage.setItem('au-fourneau-classement', CLASSEMENT);   // propre à ce téléphone, jamais partagé
  } catch { return; }
  let n = 0;
  for (const s of E.stock) {
    const id = detecter(s.nom);
    const nouveau = NOUVEAUX_31.includes(id) && (!s.ing || ['fruit', 'legume'].includes(ING[s.ing]?.cat));
    if (id && !s.pourMenus && (!s.ing || nouveau || ids.includes(id)) && s.ing !== id) { s.ing = id; s.lieu ||= lieuParDefaut(id, s.nom); n++; }
  }
  for (const q of E.reglages.quotidien || []) {
    const id = q.cle.startsWith('n:') && detecter(q.nom);
    if (id === 'cafe' || id === 'chips') { q.cle = `i:${id}`; n++; }
  }
  if (n) { sauver(); rendreSiPossible(); }
}
function analyserSaisie(texte) {
  return texte.split(/[,;\n]+/).map(s => s.trim()).filter(Boolean).map(s => {
    const m = s.match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|ml|cl|l|tranches?|gousses?)?\s+(?:de\s+|d['’]\s*)?(.+)$/i);
    let q = null, u = null, nom = s;
    if (m) { q = parseFloat(m[1].replace(',', '.')); u = (m[2] || '').toLowerCase(); nom = m[3]; }
    const ing = detecter(nom);
    if (u === 'kg') { q *= 1000; u = 'g'; }
    if (u === 'l') { q *= 1000; u = 'ml'; }
    if (u === 'cl') { q *= 10; u = 'ml'; }
    if (u && u.startsWith('tranche')) u = 'tranche';
    if (u && u.startsWith('gousse')) u = 'gousse';
    if (!u) u = ing ? (ING[ing].unite === 'g' || ING[ing].unite === 'ml' ? 'pièce' : ING[ing].unite) : 'pièce';
    return { id: uid(), nom: nom.charAt(0).toUpperCase() + nom.slice(1), ing, q, u, peremption: '', lieu: lieuParDefaut(ing, nom) };
  });
}

/* ---------- Goûts & contraintes ---------- */
function interditPour(ing, p) {
  if ((p.allergies || []).some(a => ing.allergenes.includes(a))) return true;
  switch (p.regime) {
    case 'sans_porc': return ing.porc;
    case 'pescetarien': return ing.cat === 'viande';
    case 'vegetarien': return ing.cat === 'viande' || ing.cat === 'poisson';
    case 'vegan': return ['viande', 'poisson', 'laitier', 'fromage', 'oeuf'].includes(ing.cat)
      || ing.allergenes.some(a => ['lactose', 'oeuf', 'poisson', 'crustaces'].includes(a));
  }
  return false;
}
const interdit = id => E.personnes.filter(p => interditPour(ING[id], p));
// Le placard compte aussi : beurre, farine ou moutarde d'une recette doivent respecter les allergies.
const compatible = r => r.ing.every(x => interdit(x.i).length === 0)
  && (r.placard || []).every(p => !ING[p] || interdit(p).length === 0)
  && (r.autres || []).every(a => { const id = detecter(a.nom); return !id || interdit(id).length === 0; });
// Produits transformés d'une recette, à vérifier sur l'étiquette quand quelqu'un a une allergie.
function aVerifier(r) {
  const allergiques = E.personnes.filter(p => p.allergies?.length);
  if (!allergiques.length) return null;
  const ids = [...new Set([...(r.ing || []).map(x => x.i), ...(r.placard || [])].filter(i => ING[i]?.transforme))];
  return ids.length ? { ids, qui: allergiques.map(p => p.nom) } : null;
}

const MOTS_CATEGORIE = { viande: 'viande', poisson: 'poisson', fromage: 'fromage', legume: 'legume', feculent: 'feculent', 'fruit de mer': 'poisson', laitage: 'laitier', legumineuse: 'legumineuse' };
function goutVise(gout, ids) {
  const n = norm(gout);
  if (MOTS_CATEGORIE[n]) return ids.some(i => ING[i].cat === MOTS_CATEGORIE[n]);
  const id = detecter(gout);
  if (ING[id]?.vague && !ids.includes(id)) return null;   // famille large : on cherche aussi le mot dans la recette
  return id ? ids.includes(id) : null;
}
function correspond(r, gout) {
  const v = goutVise(gout, r.ing.map(x => x.i));
  return v === null ? norm(r.nom).includes(norm(gout)) : v;
}
function avisRecette(r) {
  let score = 0; const alertes = [], fans = new Set();
  for (const p of E.personnes) {
    for (const g of p.naimePas || []) if (correspond(r, g)) { score -= 7; alertes.push(`${p.nom} n'aime pas : ${g}`); }
    for (const g of p.aime || []) if (correspond(r, g)) { score += 2; fans.add(p.nom); }
  }
  return { score, alertes, fans: [...fans] };
}
function appreciation(id) {
  let s = 0;
  for (const p of E.personnes) {
    if ((p.naimePas || []).some(g => goutVise(g, [id]))) s -= 2;
    if ((p.aime || []).some(g => goutVise(g, [id]))) s += 1;
  }
  return s;
}

/* ---------- Menus ---------- */
/* Registres : ils se cumulent (léger + rapide = léger et rapide). */
const RAPIDE = 20;
// Un ingrédient non reconnu peut être de la viande : dans le doute, la recette n'est pas dite végétarienne.
const vegetarienne = r => ![...r.ing.map(x => x.i), ...(r.autres || []).map(a => detecter(a.nom))].some(i => i === 'raviolis' || i === 'soupes') && [...r.ing.map(x => x.i), ...(r.placard || []).filter(p => ING[p])].every(i => !['viande', 'poisson'].includes(ING[i]?.cat))
  && (r.autres || []).every(a => { const id = detecter(a.nom); return id && !['viande', 'poisson'].includes(ING[id].cat); });
// Repas complet : une protéine, un vrai légume (pas seulement oignon ou ail) et un féculent.
const EQUILIBRE_MAX = 45;
const equilibre = r => {
  const cats = r.ing.map(x => ING[x.i]?.cat);
  return cats.some(c => ['viande', 'poisson', 'oeuf', 'legumineuse'].includes(c)) && cats.includes('feculent')
    && r.ing.some(x => x.i === 'tomates_concassees' || (ING[x.i]?.cat === 'legume' && !['oignons', 'ail', 'herbes', 'mais'].includes(x.i)));
};
const REGISTRES = {
  equilibre: { nom: '🍽️ Simple et équilibré', aide: `viande, poisson ou œufs, légumes et féculent, 30 à ${EQUILIBRE_MAX} min`, ok: r => r.temps >= 25 && r.temps <= EQUILIBRE_MAX && equilibre(r) },
  leger: { nom: '🥗 Léger', aide: 'soupes, salades, légumes, poissons', ok: r => !!r.leger },
  vegetarien: { nom: '🌱 Végétarien', aide: 'sans viande ni poisson', ok: vegetarienne },
  rapide: { nom: '⚡ Rapide', aide: `${RAPIDE} min maximum`, ok: r => r.temps <= RAPIDE },
};
const dansRegistres = (r, regs) => regs.every(k => !REGISTRES[k] || REGISTRES[k].ok(r));
// Menus composés avec les anciens styles « à cuisiner » et « sans cuisson » : devenus « rapide ».
const registresActuels = regs => [...new Set(regs.map(k => ['cuisine', 'froid'].includes(k) ? 'rapide' : k))];
// Choix faits à la composition, gardés avec les menus (donc partagés avec la famille).
const optionsMenu = () => ({ placards: E.menu?.options?.placards !== false, registres: registresActuels(E.menu?.options?.registres || []) });
const nomsRegistres = regs => regs.map(k => REGISTRES[k]?.nom).filter(Boolean);
function principale(r) {
  return r.ing.map(x => ING[x.i]?.cat).find(c => ['viande', 'poisson', 'legumineuse', 'oeuf'].includes(c)) || 'autre';
}
// Finir ce qui est entamé : un produit frais ouvert (en stock, ou par un autre repas des menus) passe avant.
const FRAIS = ['laitier', 'fromage', 'viande', 'poisson', 'legume', 'fruit'];
const SE_GARDE = ['oignons', 'ail', 'carottes', 'mais', 'petits_pois', 'citron', 'pommes'];   // se gardent des semaines
const frais = id => FRAIS.includes(ING[id]?.cat) && !SE_GARDE.includes(id);
const JOURS_RESTE = 3;
function entamesStock() {
  return new Set(E.stock.filter(s => s.ing && frais(s.ing) && (s.niveau || (s.qInit != null && +s.q < s.qInit))).map(s => s.ing));
}
// Produits frais ouverts par les autres repas des menus, à 3 jours près (avant : seulement les repas d'avant).
function ouvertsAutour(ji, m, avant = false) {
  const o = optionsMenu().placards ? entamesStock() : new Set(), ici = ji * 2 + (m === 'soir' ? 1 : 0);
  (E.menu?.jours || []).forEach((j, k) => {
    if (Math.abs(k - ji) > JOURS_RESTE) return;
    for (const [mm, id] of Object.entries(j.repas)) {
      const pos = k * 2 + (mm === 'soir' ? 1 : 0);
      if (pos === ici || (avant && pos > ici)) continue;
      recette(id)?.ing.forEach(x => frais(x.i) && o.add(x.i));
    }
  });
  return o;
}
const finit = (r, ouverts) => ouverts ? [...new Set(r.ing.map(x => x.i).filter(i => frais(i) && ouverts.has(i)))] : [];
// Le plus rapide passe devant, sans que les plats froids de l'appli envahissent les menus.
const pointsTemps = (r, regs = []) => (regs.includes('equilibre') ? 0 : (35 - r.temps) / 5) - (r.sansCuisson && !r.perso ? 3 : 0);
function scoreMenu(r, d, ouverts = null, regs = []) {
  let s = avisRecette(r).score + pointsTemps(r, regs) + (r.perso ? 2 : 0);   // nos recettes passent un peu avant
  s += Math.min(finit(r, ouverts).length, 2) * 3;
  for (const x of r.ing) {
    const k = d[x.i];
    if (k && (k.q > 0 || k.inconnu)) { s += 2; if (k.urgence <= 3) s += 2; }
  }
  return s;
}
// tous : pour un choix à la main, nos recettes restent proposées même si elles sont plus longues.
// Le style « équilibré » demande des plats plus longs : il passe outre le temps maximum du foyer.
function candidats(tous = false, regs = []) {
  const max = regs.includes('equilibre') ? Math.max(EQUILIBRE_MAX, E.reglages.tempsMax) : E.reglages.tempsMax;
  return toutesRecettes().filter(r => compatible(r) && dansRegistres(r, regs) && (r.temps <= max || (tous && r.perso)));
}
function choisir(cands, d, pris, prec, ouverts = null, regs = []) {
  let pool = cands.filter(r => !pris.has(r.id));
  if (!pool.length) pool = cands;
  return pool.map(r => ({ r, s: scoreMenu(r, d, ouverts, regs) + Math.random() * 4 - (prec && principale(r) === principale(prec) ? 2 : 0) }))
    .sort((a, b) => b.s - a.s)[0].r;
}
/* Repas hors de la maison (ou à part) : reglages.hors = { date: { m: ['soir'], note } }, partagé avec le foyer. */
const MOMENTS = ['midi', 'soir'];
const estHors = (date, m) => !!E.reglages.hors?.[date]?.m?.includes(m);
function jourPlus(date, n) {
  const d = new Date(date + 'T12:00'); d.setDate(d.getDate() + n);
  return iso(d);
}
const nomJour = (date, weekday = 'long') => new Date(date + 'T12:00').toLocaleDateString('fr-FR', { weekday, day: 'numeric', month: 'short' });
// Replace les plats à venir, dans le même ordre, sur les repas pris à la maison. Les plats cuisinés ne bougent pas.
/* Menus gardés : l'ancien menu est mis de côté avant d'être remplacé ; on peut aussi en garder un sous un nom. */
const MAX_AUTO = 5;
const copie = x => JSON.parse(JSON.stringify(x));
const platsMenu = menu => (menu?.jours || []).flatMap(j => MOMENTS.filter(m => j.repas[m]).map(m => j.repas[m]));
const parQuand = (a, b) => b.quand.localeCompare(a.quand);
function garderMenu(nom = '') {
  if (!platsMenu(E.menu).length) return null;
  const memes = JSON.stringify(E.menu.jours);
  const deja = E.menusGardes.find(g => !!g.nom === !!nom && JSON.stringify(g.menu.jours) === memes);
  const g = deja || { id: uid() };
  Object.assign(g, { quand: new Date().toISOString(), menu: copie(E.menu), coches: copie(E.coches) });
  if (nom) g.nom = nom;
  if (!deja) E.menusGardes.push(g);
  const trop = E.menusGardes.filter(x => !x.nom).sort(parQuand).slice(MAX_AUTO);
  E.menusGardes = E.menusGardes.filter(x => !trop.includes(x));
  return g;
}
function remettreMenu(id) {
  const g = E.menusGardes.find(x => x.id === id);
  if (!g) return false;
  garderMenu();   // le menu actuel est gardé à son tour : on peut revenir en arrière
  E.menu = copie(g.menu); E.coches = copie(g.coches || {});
  const auj = aujourdhui();
  if (E.menu.jours.at(-1).date < auj) {   // semaine passée : on la refait à partir d'aujourd'hui
    E.menu.jours = E.menu.jours.filter(j => Object.keys(j.repas).length).map((j, k) => ({ date: jourPlus(auj, k), repas: j.repas, cuisine: {} }));
    E.coches = {};
  }
  replacerPlats();
  if (!g.nom) E.menusGardes = E.menusGardes.filter(x => x.id !== id);   // il redevient le menu en cours
  return true;
}
const menuDavant = () => E.menusGardes.filter(g => !g.nom && Date.now() - new Date(g.quand) < 7 * 864e5).sort(parQuand)[0];
function voirMenusGardes() {
  const carte = g => {
    const plats = platsMenu(g.menu).map(i => recette(i)?.nom).filter(Boolean), d = new Date(g.quand);
    const quand = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    return `<section class="carte"><h3>${g.nom ? '⭐ ' + esc(g.nom) : 'Remplacé ' + quand}</h3>
      <p class="discret">${plats.length} plat${plats.length > 1 ? 's' : ''} : ${esc(plats.join(', '))}</p>
      <div class="barre"><button class="btn principal" data-action="remettre-menu" data-id="${g.id}">↩️ Remettre</button>
      <button class="btn" data-action="suppr-menu" data-id="${g.id}">Supprimer</button></div></section>`;
  };
  const noms = E.menusGardes.filter(g => g.nom).sort(parQuand), autos = E.menusGardes.filter(g => !g.nom).sort(parQuand);
  ouvrir(`<h2>🗂️ Menus gardés</h2>
    ${platsMenu(E.menu).length ? `<form data-form="garder-menu" class="ligne"><input name="nom" placeholder="Nom du menu en cours" aria-label="Nom du menu en cours" autocomplete="off" maxlength="60">
      <button class="btn principal">💾 Garder</button></form>` : ''}
    ${noms.map(carte).join('')}
    ${autos.length ? `<h3>Gardés tout seuls</h3><p class="discret">Les ${MAX_AUTO} derniers menus remplacés.</p>${autos.map(carte).join('')}` : ''}
    ${noms.length || autos.length ? '' : '<p class="discret">Aucun pour l\'instant. Quand tu recomposes, l\'ancien menu est gardé ici tout seul.</p>'}
    <div class="barre"><button class="btn" data-action="fermer">Fermer</button></div>`);
}
function replacerPlats() {
  const jours = E.menu?.jours, auj = aujourdhui();
  if (!jours?.length || jours.at(-1).date < auj) return;
  for (const m of MOMENTS) {
    const file = [];
    for (const j of jours) {
      if (j.date < auj || j.cuisine?.[m] || !(m in j.repas)) continue;
      file.push(j.repas[m]); delete j.repas[m];
    }
    for (let k = 0; file.length && k < 400; k++) {
      if (k === jours.length) jours.push({ date: jourPlus(jours[k - 1].date, 1), repas: {}, cuisine: {} });
      const j = jours[k];
      if (j.date >= auj && !(m in j.repas) && !estHors(j.date, m)) j.repas[m] = file.shift();
    }
  }
  while (jours.length > 1 && jours.at(-1).date >= auj && !Object.keys(jours.at(-1).repas).length) jours.pop();
}
function genererMenu(options = optionsMenu()) {
  const regs = options.registres, cands = candidats(false, regs);
  if (!cands.length) return toast(`Aucune recette ne respecte ${regs.length ? 'ces choix et ' : ''}toutes les contraintes du foyer. Essaie d'augmenter le temps maximum${regs.length ? ' ou de décocher un style' : ''}.`);
  const d = options.placards ? dispo() : {}, pris = new Set(), jours = [], entames = options.placards ? entamesStock() : new Set();
  let prec = null, ouvertures = [], finis = 0;
  // Autant de repas que demandé : les jours d'absence allongent la période au lieu de faire perdre des plats.
  const restants = Object.fromEntries(E.reglages.repas.map(m => [m, E.reglages.jours]));
  for (let j = 0; j < 400 && Object.values(restants).some(n => n > 0); j++) {
    const date = jourPlus(aujourdhui(), j);
    const repas = {};
    for (const m of MOMENTS) {
      if (!restants[m] || estHors(date, m)) continue;
      restants[m]--;
      const ouverts = new Set([...entames, ...ouvertures.filter(o => j - o.j <= JOURS_RESTE).map(o => o.i)]);
      if (cands.every(x => pris.has(x.id))) { pris.clear(); if (prec) pris.add(prec.id); }   // tout a servi : on recommence un tour
      const r = choisir(cands, d, pris, prec, ouverts, regs);
      repas[m] = r.id; pris.add(r.id); prec = r;
      // Un reste repris est considéré comme fini ; un produit frais neuf ouvre un reste pour les jours suivants.
      for (const i of new Set(r.ing.map(x => x.i).filter(frais))) {
        if (ouverts.has(i)) { finis++; entames.delete(i); ouvertures = ouvertures.filter(o => o.i !== i); }
        else ouvertures.push({ i, j });
      }
    }
    jours.push({ date, repas, cuisine: {} });
  }
  garderMenu();
  E.menu = { jours, options }; E.coches = {};
  sauver(); fermer(); rendre();
  toast(`Menus prêts !${finis ? ` ${finis} reste${finis > 1 ? 's' : ''} fini${finis > 1 ? 's' : ''} dans la semaine ♻️.` : ''} La liste de courses est à jour.`);
}
function besoins() {
  const b = {}, n = nbCouverts(), auj = aujourdhui();
  for (const j of E.menu?.jours || []) {
    if (j.date < auj) continue;
    for (const [m, id] of Object.entries(j.repas)) {
      const r = recette(id);
      if (!r || j.cuisine?.[m]) continue;
      for (const x of r.ing) {
        const e = b[x.i] ||= { q: 0, recettes: [] };
        e.q += x.q * n;
        if (!e.recettes.includes(r.nom)) e.recettes.push(r.nom);
      }
    }
  }
  return b;
}

/* ---------- Courses ---------- */
function listeCourses() {
  const b = besoins(), d = dispo(), achats = [], enStock = [];
  for (const [id, e] of Object.entries(b)) {
    const ing = ING[id], k = d[id];
    if (ing.cat === 'basique') continue;
    if (e.q === 0) { (k ? enStock : achats).push({ id, q: null, recettes: e.recettes }); continue; }
    if (k?.inconnu) { enStock.push({ id, q: e.q, recettes: e.recettes }); continue; }
    const manque = e.q - (k?.q || 0);
    if (manque <= 0.01) enStock.push({ id, q: e.q, recettes: e.recettes });
    else achats.push({ id, q: arrondiAchat(manque, ing.unite), recettes: e.recettes });
  }
  return { achats, enStock };
}
function texteListe() {
  const { achats } = listeCourses();
  const lignes = achats.filter(a => !E.coches[a.id]).map(a => `- ${ING[a.id].nom} : ${fmtQ(a.q, ING[a.id].unite)}`);
  E.extras.filter(x => !x.fait).forEach(x => lignes.push(`- ${x.nom}`));
  return 'Liste de courses\n' + lignes.join('\n');
}
// Version fichier : rangée par rayon, sans ce qui est déjà coché.
function fichierListe() {
  const parRayon = {};
  listeCourses().achats.filter(a => !E.coches[a.id]).forEach(a => (parRayon[ING[a.id].rayon] ||= []).push(`${ING[a.id].nom} : ${fmtQ(a.q, ING[a.id].unite)}`));
  const blocs = Object.entries(parRayon).sort();
  const extras = E.extras.filter(x => !x.fait).map(x => x.nom);
  if (extras.length) blocs.push(['À ajouter', extras]);
  if (!blocs.length) return '';
  const date = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  return [`Liste de courses, ${date}`, ...blocs.map(([nom, l]) => [nom.toUpperCase(), ...l.map(x => `[ ] ${x}`)].join('\r\n'))].join('\r\n\r\n') + '\r\n';
}

/* ---------- Idées avec ce qui reste ---------- */
function resteDispo() {
  const d = dispo(), b = besoins(), r = {};
  for (const [id, k] of Object.entries(d)) {
    if (ING[id].cat === 'basique') continue;
    if (k.inconnu) { if (!b[id]) r[id] = { q: null, urgence: k.urgence }; continue; }
    const q = k.q - (b[id]?.q || 0);
    if (q > 0.01) r[id] = { q, urgence: k.urgence };
  }
  return r;
}
const pointsUrgence = u => (u <= 3 ? 3 : u <= 6 ? 1 : 0);
function qDefaut(id) {
  const i = ING[id];
  if (i.unite === 'g') return id === 'pommes_de_terre' ? 200 : i.cat === 'feculent' ? 80 : ['viande', 'poisson'].includes(i.cat) ? 100 : 60;
  if (i.unite === 'ml') return 50;
  if (i.unite === 'tranche') return 2;
  return i.cat === 'legume' ? 0.5 : 1;
}
/* Idées : filtres « ce soir » et source, propres à cet appareil, remis à zéro chaque jour. */
const FILTRES_SOIR = {
  viande: { nom: 'Sans viande', exclut: i => i.cat === 'viande' },
  poisson: { nom: 'Sans poisson', exclut: i => i.cat === 'poisson' },
  porc: { nom: 'Sans porc', exclut: i => i.porc },
  laitier: { nom: 'Sans laitage', exclut: i => i.cat === 'laitier' || i.cat === 'fromage' },
};
const SOURCES = { reserves: '🏠 Mes réserves', courses: '🛒 Mes courses', libre: '✨ Sans le stock' };
const CLE_IDEES = 'au-fourneau-idees';
function lireIdees() {
  try {
    const x = JSON.parse(localStorage.getItem(CLE_IDEES));
    if (x?.jour === aujourdhui()) return { filtres: x.filtres || [], sans: x.sans || [], source: SOURCES[x.source] ? x.source : 'reserves', jour: x.jour };
  } catch { /* rien */ }
  return { filtres: [], sans: [], source: 'reserves', jour: aujourdhui() };
}
let choixIdees = lireIdees();
function garderIdees() { choixIdees.jour = aujourdhui(); localStorage.setItem(CLE_IDEES, JSON.stringify(choixIdees)); }
const exclusSoir = id => {
  const i = ING[id];
  if (!i) return false;
  return choixIdees.filtres.some(f => FILTRES_SOIR[f]?.exclut(i)) || choixIdees.sans.some(m => goutVise(m, [id]) === true);
};
// Une recette passe si aucun de ses ingrédients n'est écarté ce soir (et que son nom ne contient pas un mot écarté).
const okSoir = r => !r.ing.some(x => exclusSoir(x.i))
  && !(r.autres || []).some(a => { const id = detecter(a.nom); return id && exclusSoir(id); })
  && !choixIdees.sans.some(m => goutVise(m, r.ing.map(x => x.i)) === null && norm(r.nom).includes(norm(m)));
const texteSoir = () => [...choixIdees.filtres.map(f => FILTRES_SOIR[f].nom.toLowerCase()), ...choixIdees.sans.map(m => 'sans ' + m)];
// Ce qui sert de base aux idées selon la source choisie.
function baseIdees() {
  const reste = resteDispo();
  if (choixIdees.source !== 'courses') return reste;
  const { achats } = listeCourses();
  for (const a of achats) if (!reste[a.id]) reste[a.id] = { q: a.q, urgence: Infinity, courses: true };
  for (const x of E.extras) {
    const id = detecter(x.nom);
    if (id && !['basique', 'animaux'].includes(ING[id].cat) && !reste[id]) reste[id] = { q: null, urgence: Infinity, courses: true };
  }
  return reste;
}
// Sans le stock : des recettes rapides selon les goûts, avec ce qu'il faut acheter.
function ideesLibres() {
  const n = nbCouverts(), d = dispo(), out = [];
  for (const r of candidats(true)) {
    if (!okSoir(r)) continue;
    const utilise = r.ing.filter(x => d[x.i]).map(x => x.i);
    const manque = r.ing.filter(x => !d[x.i] && ING[x.i]?.cat !== 'basique').map(x => x.i);
    const score = avisRecette(r).score + pointsTemps(r) + utilise.length + (r.perso ? 2 : 0) + Math.random() * (alea + 2);
    out.push({ type: 'recette', id: r.id, nom: r.nom, temps: r.temps, utilise, manque, score,
      lignes: lignesRecette(r, n), etapes: r.etapes, placard: r.placard });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 8);
}
function ideesRecettes(reste) {
  const n = nbCouverts(), out = [], auMenu = new Set(Object.values(E.menu?.jours || []).flatMap(j => Object.values(j.repas)));
  for (const r of toutesRecettes()) {
    if (!compatible(r) || !okSoir(r) || auMenu.has(r.id)) continue;
    const utilise = [], manque = [];
    for (const x of r.ing) {
      const k = reste[x.i];
      if (k && (k.q == null || x.q === 0 || k.q >= x.q * n * 0.6)) utilise.push(x.i);
      else if (x.q > 0) manque.push(x.i);
    }
    const essentiels = r.ing.filter(x => x.q > 0).length;
    if (manque.length > 1 || utilise.length < 2 || (manque.length === 1 && essentiels <= 2)) continue;
    const score = utilise.length * 2 - manque.length * 4 + utilise.reduce((s, i) => s + pointsUrgence(reste[i].urgence), 0)
      + avisRecette(r).score + (35 - r.temps) / 5 + Math.random() * alea;
    out.push({ type: 'recette', id: r.id, nom: r.nom, temps: r.temps, utilise, manque, score,
      lignes: lignesRecette(r, n), etapes: r.etapes, placard: r.placard });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, 6);
}
function ideesModeles(reste) {
  const n = nbCouverts(), out = [];
  const ok = id => reste[id] && interdit(id).length === 0 && !exclusSoir(id) && appreciation(id) >= 0;
  const prio = id => pointsUrgence(reste[id].urgence) + appreciation(id) + Math.random() * (alea + 0.5);
  const tri = ids => ids.map(id => [id, prio(id)]).sort((a, b) => b[1] - a[1]).map(x => x[0]);
  for (const m of MODELES) {
    let base = null, valide = true;
    for (const b of m.base) {
      const c = tri(b.choix.filter(ok));
      if (!c.length) { valide = false; break; }
      base = { i: c[0], q: b.q ?? qDefaut(c[0]) };
    }
    if (!valide) continue;
    const garn = [];
    for (const g of m.groupes) {
      const c = tri(g.ids.filter(id => ok(id) && id !== base?.i && !garn.includes(id))).slice(0, g.max);
      if (c.length < g.min) { valide = false; break; }
      garn.push(...c);
    }
    if (!valide || !garn.length) continue;
    const nomsG = garn.map(i => minus(ING[i].nom));
    const nomBase = base ? minus(ING[base.i].nom) : '';
    const titre = m.id === 'poelee' ? `Poêlée de ${nomBase} aux ${liste(nomsG)}` : `${m.titre} : ${liste(nomsG)}`;
    const utilise = [...(base ? [base.i] : []), ...garn];
    const lignes = [...(base ? [{ i: base.i, q: base.q * n }] : []), ...garn.map(i => ({ i, q: qDefaut(i) * n }))];
    out.push({ type: 'modele', id: m.id + ':' + utilise.join('+'), nom: titre, temps: m.temps, utilise, manque: [],
      lignes, etapes: m.etapes(nomBase, liste(nomsG)), placard: ['sel', 'poivre', 'huile'],
      score: utilise.reduce((s, i) => s + pointsUrgence(reste[i].urgence), 0) + (35 - m.temps) / 10 });
  }
  return out.sort((a, b) => b.score - a.score);
}

/* ---------- Rendu ---------- */
const vue = document.getElementById('vue');
const TITRES = { menus: 'Menus de la semaine', courses: 'Liste de courses', stock: 'Mes réserves', idees: 'Idées repas', recettes: 'Mes recettes', foyer: 'Le foyer' };

// Ne pas effacer ce que quelqu'un est en train de taper quand une mise à jour arrive.
let rendreEnAttente = false;
function rendreSiPossible() {
  const a = document.activeElement;
  if (a && vue.contains(a) && a.matches('input, select, textarea')) { rendreEnAttente = true; return; }
  rendre();
}
vue.addEventListener('focusout', () => { if (rendreEnAttente) { rendreEnAttente = false; setTimeout(rendreSiPossible, 0); } });

function rendre() {
  document.getElementById('titre').textContent = TITRES[onglet];
  document.querySelectorAll('.onglets button').forEach(b => b.classList.toggle('actif', b.dataset.onglet === onglet));
  vue.innerHTML = { menus: vueMenus, courses: vueCourses, stock: vueStock, idees: vueIdees, recettes: vueRecettes, foyer: vueFoyer }[onglet]();
  if (onglet === 'stock' && rechercheStock) filtrerStock();
}
// Pendant une recherche : on ouvre tous les groupes et toucher un produit propose de le retirer.
function filtrerStock() {
  const q = norm(rechercheStock);
  let trouves = 0;
  vue.querySelectorAll('[data-cherche]').forEach(b => {
    const ok = !q || b.dataset.cherche.includes(q);
    b.hidden = !ok; trouves += ok;
    b.querySelector('.corps').dataset.action = q ? 'retirer-choix' : 'editer-stock';
  });
  vue.querySelectorAll('details.groupe').forEach(d => {
    d.hidden = !!q && !d.querySelector('[data-cherche]:not([hidden])');
    if (q) d.open = true; else d.open = !replies.has(d.dataset.groupe);
  });
  const vide = document.getElementById('recherche-vide');
  if (vide) vide.hidden = !q || trouves > 0;
}

function vueMenus() {
  const intro = E.personnes.length ? '' : `<div class="carte info">Commence par présenter le foyer (onglet <b>Foyer</b>) pour que les menus respectent les goûts de chacun.</div>`;
  if (!E.menu) {
    return `${intro}<div class="vide"><p>Aucun menu pour l'instant.</p>
      <button class="btn principal" data-action="generer">Composer les menus</button>
      <button class="btn" data-action="nos-jours">📅 Nos jours à la maison</button>
      ${E.menusGardes.length ? '<button class="btn" data-action="menus-gardes">🗂️ Menus gardés</button>' : ''}
      <p class="discret">${E.reglages.jours} jours · ${E.reglages.repas.join(' et ')} · ${E.reglages.tempsMax} min max · ${nbCouverts()} couverts</p></div>`;
  }
  const jours = E.menu.jours.map((j, ji) => {
    const passe = j.date < aujourdhui(), nom = nomJour(j.date);
    const repas = MOMENTS.filter(m => m in j.repas || estHors(j.date, m)).map(moment => {
      if (!(moment in j.repas)) return `<div class="repas hors"><span class="moment">${moment}</span><button class="lien" data-action="nos-jours">${E.reglages.hors[j.date].note ? '🎉 ' + esc(E.reglages.hors[j.date].note) : '🧳 Pas à la maison'}</button></div>`;
      const id = j.repas[moment];
      const r = recette(id);
      if (!r) return `<div class="repas"><span class="moment">${moment}</span><button class="lien" data-action="changer" data-j="${ji}" data-m="${moment}">Choisir un plat</button></div>`;
      const a = avisRecette(r), fait = j.cuisine?.[moment], f = fait ? [] : finit(r, ouvertsAutour(ji, moment, true));
      return `<div class="repas ${fait ? 'fait' : ''}">
        <span class="moment">${moment}</span>
        <button class="plat" data-action="voir" data-id="${r.id}" data-j="${ji}" data-m="${moment}">
          <span class="nom">${esc(r.nom)}</span>
          <span class="meta">⏱ ${r.temps} min${a.alertes.length ? ' · <span class="alerte">⚠ ' + a.alertes.length + '</span>' : ''}${a.fans.length ? ' · ❤ ' + esc(a.fans.join(', ')) : ''}${f.length ? ' · ♻️ finit ' + esc(f.map(i => minus(ING[i].nom)).join(', ')) : ''}</span>
        </button>
        <button class="icone" title="Changer" aria-label="Changer de plat" data-action="changer" data-j="${ji}" data-m="${moment}">🔀</button>
      </div>`;
    }).join('');
    if (!repas) return '';
    return `<section class="jour ${passe ? 'passe' : ''}"><h2>${nom}</h2>${repas}</section>`;
  }).join('');
  const o = optionsMenu();
  return `${intro}<div class="barre"><button class="btn" data-action="generer">🎲 Recomposer</button>
    <button class="btn" data-action="onglet" data-o="courses">🛒 Voir la liste</button></div>
    <div class="barre"><button class="btn" data-action="nos-jours">📅 Nos jours à la maison</button>
    <button class="btn" data-action="menus-gardes">🗂️ Menus gardés</button></div>
    ${menuDavant() ? '<p><button class="lien" data-action="menu-davant">↩️ Revenir au menu d\'avant</button></p>' : ''}
    <p class="discret">${[o.placards ? '🏠 Avec mes placards' : '✨ Sans tenir compte des placards', ...nomsRegistres(o.registres)].join(' · ')}</p>${jours}`;
}

function vueCourses() {
  if (!E.menu && !E.extras.length) return `<div class="vide"><p>La liste se remplit toute seule à partir des menus, en retirant ce que tu as déjà en stock.</p><button class="btn principal" data-action="onglet" data-o="menus">Composer les menus</button></div>`;
  const { achats, enStock } = listeCourses();
  const parRayon = {};
  achats.forEach(a => (parRayon[ING[a.id].rayon] ||= []).push(a));
  const rayons = Object.entries(parRayon).sort().map(([rayon, items]) => `<section class="rayon"><h2>${rayon}</h2>
    ${items.map(a => `<label class="article ${E.coches[a.id] ? 'coche' : ''}">
      <input type="checkbox" data-action="cocher" data-id="${a.id}" ${E.coches[a.id] ? 'checked' : ''}>
      <span class="nom">${esc(ING[a.id].nom)} <b>${fmtQ(a.q, ING[a.id].unite)}</b></span>
      <span class="pour">${esc(a.recettes.join(' · '))}</span></label>`).join('')}</section>`).join('');
  const extras = `<section class="rayon"><h2>À ajouter</h2>
    ${E.extras.map(x => `<label class="article ${x.fait ? 'coche' : ''}"><input type="checkbox" data-action="cocher-extra" data-id="${x.id}" ${x.fait ? 'checked' : ''}>
      <span class="nom">${esc(x.nom)}</span><button class="icone" aria-label="Retirer" data-action="suppr-extra" data-id="${x.id}">✕</button></label>`).join('')}
    <form class="ligne" data-form="extra"><input name="nom" placeholder="Autre chose : lessive, fruits…" autocomplete="off"><button class="btn">Ajouter</button></form></section>`;
  const stockInfo = enStock.length ? `<details class="carte"><summary>Déjà dans tes réserves (${enStock.length})</summary>
    <p class="discret">${enStock.map(a => esc(ING[a.id].nom)).join(', ')}</p></details>` : '';
  const nbCoches = achats.filter(a => E.coches[a.id]).length + E.extras.filter(x => x.fait).length;
  return `${achats.length ? rayons : '<div class="carte info">Tout ce qu\'il faut pour les menus est déjà en stock 🎉</div>'}${extras}${stockInfo}
    <div class="barre"><button class="btn" data-action="fichier-liste">📄 Enregistrer en fichier texte</button></div>
    <div class="barre collante"><button class="btn" data-action="partager">📤 Partager</button>
    <button class="btn principal" data-action="ranger" ${nbCoches ? '' : 'disabled'}>${nbCoches ? `Ranger ${nbCoches} article${nbCoches > 1 ? 's' : ''} dans le stock` : 'Coche ce que tu as acheté'}</button></div>`;
}

// Tri du stock : propre à chaque appareil (non partagé avec la famille).
const TYPES = {
  viande: '🥩 Viandes & charcuterie', poisson: '🐟 Poissons & fruits de mer', legume: '🥕 Légumes', fruit: '🍎 Fruits',
  feculent: '🍝 Féculents & pain', legumineuse: '🫘 Légumineuses & tofu', laitier: '🥛 Produits laitiers', fromage: '🧀 Fromages',
  oeuf: '🥚 Œufs', epicerie: '🥫 Épicerie', cereales: '🥣 Épicerie : céréales', sauce: '🍅 Épicerie : sauces',
  boisson: '🥤 Épicerie : boissons', aperitif: '🥜 Épicerie : apéritif', chips: '🥔 Épicerie : chips', basique: '🧂 Basiques du placard',
  animaux: '🐾 Animaux',
};
const TRIS = { date: 'Date', type: 'Type', lieu: 'Endroit' };
let rechercheStock = '';
let triStock = TRIS[localStorage.getItem('au-fourneau-tri')] ? localStorage.getItem('au-fourneau-tri') : 'date';
function groupesStock(items) {
  if (triStock === 'date') return [[null, null, items]];
  const ordre = triStock === 'type' ? Object.keys(TYPES) : E.lieux.map(l => l.id);
  const noms = triStock === 'type' ? TYPES : Object.fromEntries(E.lieux.map(l => [l.id, esc(nomLieu(l.id))]));
  const cleDe = s => triStock === 'type' ? (ING[s.ing]?.type || '') : (s.lieu || '');
  const groupes = new Map([...ordre, ''].map(k => [k, []]));
  items.forEach(s => (groupes.get(cleDe(s)) || groupes.get('')).push(s));
  return [...groupes].filter(([, l]) => l.length)
    .map(([k, l]) => [`${triStock}:${k}`, k ? noms[k] : (triStock === 'type' ? '❓ Non classés' : '📍 Endroit non précisé'), l]);
}
// Groupes repliés, mémorisés sur cet appareil.
const replies = new Set(JSON.parse(localStorage.getItem('au-fourneau-replies') || '[]'));
document.addEventListener('toggle', e => {
  const g = e.target.dataset?.groupe;
  if (!g || rechercheStock) return;
  if (e.target.open) replies.delete(g); else replies.add(g);
  localStorage.setItem('au-fourneau-replies', JSON.stringify([...replies]));
}, true);
function vueStock() {
  const items = [...E.stock].sort((a, b) => (a.peremption || '9999').localeCompare(b.peremption || '9999') || a.nom.localeCompare(b.nom));
  const ligne = s => `<div class="ligne-stock" data-cherche="${esc(norm(`${s.nom} ${ING[s.ing]?.nom || ''}`))}"><button class="article stock corps" data-action="editer-stock" data-id="${s.id}">
      <span class="nom">${estCongel(s.lieu) ? '❄️ ' : ''}${esc(s.nom)}${s.ing ? '' : ' <span class="badge">non reconnu</span>'}</span>
      <span class="qte">${s.niveau ? texteNiveau(s) : s.q == null || s.q === '' ? '' : fmtQ(+s.q, s.u)}${s.pourMenus ? ' <span class="badge">🍽️ menus</span>' : ''}</span>${badgePeremption(s.peremption, s.lieu)}</button>
      <button type="button" class="jauge" data-action="jauge" data-id="${s.id}" aria-label="Niveau de ${esc(s.nom)} : ${NIVEAUX[s.niveau] ? minus(NIVEAUX[s.niveau].nom) : 'plein'}, toucher pour changer">${NIVEAUX[s.niveau]?.icone || '⚪'}</button></div>`;
  const tri = `<div class="segments" role="group" aria-label="Trier le stock">${Object.entries(TRIS).map(([k, v]) =>
    `<button type="button" data-action="tri-stock" data-t="${k}" aria-pressed="${k === triStock}">${v}</button>`).join('')}</div>`;
  const lignes = groupesStock(items).map(([g, titre, l]) => titre
    ? `<details class="rayon groupe" data-groupe="${g}" ${replies.has(g) ? '' : 'open'}><summary><h2>${titre} <span class="compte">${l.length}</span></h2></summary>
        <div class="liste">${l.map(ligne).join('')}</div>
        ${triStock === 'lieu' ? `<button type="button" class="lien ranger" data-action="ranger-groupe" data-groupe="${g}">📦 ${g === 'lieu:' ? 'Ranger ces produits' : 'Déplacer des produits'}…</button>` : ''}</details>`
    : `<div class="liste">${l.map(ligne).join('')}</div>`).join('');
  return `<div class="barre"><button class="btn principal" data-action="scanner">📷 Scanner un code-barres</button>
      <button class="btn" data-action="editer-stock">＋ Ajouter</button>
      <button class="btn" data-action="scanner-retrait">➖ Retirer en scannant</button>
      <label class="btn">📸 Photo de produits<input type="file" accept="image/*" multiple data-action="photos" hidden></label>
      <label class="btn">🧾 Importer un ticket<input type="file" accept="image/*,application/pdf" multiple data-action="ticket" hidden></label></div>
    <form class="ligne" data-form="rapide"><input name="texte" placeholder="Ajout rapide : 6 œufs, 500 g pâtes, 2 courgettes" autocomplete="off"><button class="btn">OK</button></form>
    ${items.length ? `<input type="search" id="recherche-stock" value="${esc(rechercheStock)}" placeholder="🔍 Chercher un produit utilisé pour le retirer…" autocomplete="off" aria-label="Chercher dans le stock">
      ${tri}<p class="discret" id="recherche-vide" hidden>Aucun produit ne correspond.</p>${lignes}` : `<div class="carte info"><h2>📋 Commence par l'inventaire</h2>
        <p>Avant d'importer tes tickets de caisse, ajoute ce que tu as <b>déjà</b> : placards, frigo, congélateur.
        Sinon l'appli croira qu'il te manque ces produits, et les menus comme la liste de courses seront faussés.</p>
        <p class="discret">Le plus rapide : l'ajout rapide ci-dessus, par lots (« 2 boîtes de thon, 1 kg riz, 6 œufs, beurre »), le scan des codes-barres,
        et 📸 Photo de produits pour ce qui n'en a pas (viandes congelées, étiquettes de boucherie…).
        Ensuite, chaque ticket importé ajoutera simplement tes nouvelles courses.</p></div>`}`;
}

function carteIdee(idee, i, reste) {
  const util = idee.utilise.map(id => `<span class="puce ${reste[id]?.urgence <= 3 ? 'urgente' : ''}">${reste[id]?.courses ? '🛒 ' : ''}${esc(minus(ING[id].nom))}${reste[id]?.urgence <= 3 ? ' ⏰' : ''}</span>`).join('');
  return `<article class="carte idee">
    <h3>${esc(idee.nom)}</h3><p class="meta">⏱ ${idee.temps} min · ${nbCouverts()} pers.</p>
    <div class="puces">${util}</div>
    ${idee.manque.length ? `<p class="discret">${choixIdees.source === 'libre' ? 'À acheter' : 'Il manque'} : ${idee.manque.map(id => esc(minus(ING[id].nom))).join(', ')}</p>` : ''}
    <div class="barre"><button class="btn" data-action="voir-idee" data-i="${i}">Voir la recette</button>
    <button class="btn principal" data-action="cuisiner-idee" data-i="${i}">Je le cuisine</button></div></article>`;
}
let ideesCourantes = [];
function enteteIdees() {
  const source = `<div class="segments" role="group" aria-label="Idées à partir de">${Object.entries(SOURCES).map(([k, v]) =>
    `<button type="button" data-action="source-idees" data-s="${k}" aria-pressed="${k === choixIdees.source}">${v}</button>`).join('')}</div>`;
  const puces = [
    ...Object.entries(FILTRES_SOIR).map(([k, f]) => `<button type="button" class="filtre" data-action="filtre-soir" data-f="${k}" aria-pressed="${choixIdees.filtres.includes(k)}">${f.nom}</button>`),
    ...choixIdees.sans.map((m, i) => `<button type="button" class="filtre" data-action="oublier-sans" data-i="${i}" aria-pressed="true" aria-label="Ne plus exclure ${esc(m)}">Sans ${esc(m)} ✕</button>`),
  ].join('');
  return `${source}<div class="filtres" role="group" aria-label="Ce soir">${puces}</div>
    <form class="ligne" data-form="sans-soir"><input name="mot" placeholder="Ce soir, sans… (champignons, fromage)" autocomplete="off"><button class="btn">Exclure</button></form>
    ${choixIdees.filtres.length || choixIdees.sans.length ? '<p class="discret">Valable aujourd\'hui seulement, sur ce téléphone. Les goûts du foyer ne changent pas.</p>' : ''}`;
}
function vueIdees() {
  if (choixIdees.jour !== aujourdhui()) choixIdees = lireIdees();   // les filtres « ce soir » tombent le lendemain
  const reste = baseIdees();
  const nb = Object.keys(reste).length, libre = choixIdees.source === 'libre';
  if (!nb && !libre) {
    return `${enteteIdees()}<div class="vide"><p>${choixIdees.source === 'courses' ? 'Ni courses ni réserves pour l\'instant.' : 'Rien en réserve hors des menus prévus.'}</p>
      <button class="btn principal" data-action="source-idees" data-s="libre">✨ Des idées sans tenir compte du stock</button>
      <button class="btn" data-action="onglet" data-o="stock">Remplir le stock</button></div>`;
  }
  ideesCourantes = libre ? ideesLibres() : [...ideesModeles(reste), ...ideesRecettes(reste)].sort((a, b) => b.score - a.score);
  const ia = E.reglages.cleApi
    ? `<button class="btn" data-action="ia">✨ Demander à l'IA</button>`
    : `<button class="btn" data-action="onglet" data-o="foyer" title="Ajoute une clé API dans Foyer">✨ IA (à configurer)</button>`;
  const iaCartes = ideesIA ? ideesIA.map((r, i) => `<article class="carte idee ia"><h3>✨ ${esc(r.nom)}</h3><p class="meta">⏱ ${esc(r.temps)} min</p>
      ${r.pourquoi ? `<p class="discret">${esc(r.pourquoi)}</p>` : ''}
      <div class="barre"><button class="btn" data-action="voir-ia" data-i="${i}">Voir la recette</button>
      <button class="btn principal" data-action="cuisiner-ia" data-i="${i}">Je le cuisine</button></div></article>`).join('') : '';
  const intro = libre ? 'Recettes rapides selon les goûts du foyer, avec ce qu\'il faut acheter.'
    : choixIdees.source === 'courses' ? `${nb} ingrédient${nb > 1 ? 's' : ''} entre tes réserves et ta liste de courses (🛒), même ceux prévus pour les menus.`
    : `${nb} ingrédient${nb > 1 ? 's' : ''} disponible${nb > 1 ? 's' : ''} hors menus. Ceux qui périment bientôt passent en premier.`;
  return `${enteteIdees()}<p class="discret">${intro}</p>
    <div class="barre"><button class="btn" data-action="melanger">🎲 Autres idées</button>${ia}</div>
    ${iaCartes}
    ${ideesCourantes.length ? ideesCourantes.map((x, i) => carteIdee(x, i, reste)).join('') : `<div class="carte info">${libre ? 'Aucune recette ne passe avec les exclusions de ce soir.' : 'Pas assez d\'ingrédients compatibles pour une idée. Essaie « Sans le stock » ou l\'IA.'}</div>`}`;
}

/* ---------- Mes recettes ---------- */
function vueRecettes() {
  const carte = r => `<button class="article" data-action="voir-recette" data-id="${r.id}" data-nom="${esc(norm(r.nom))}">
    <span class="nom">${esc(r.nom)}</span><span class="meta">⏱ ${r.temps} min${r.portions ? ` · ${r.portions} pers.` : ''}</span></button>`;
  const miennes = [...E.recettes].sort((a, b) => a.nom.localeCompare(b.nom));
  return `<div class="barre"><label class="btn principal">📸 Photo d'une recette<input type="file" accept="image/*,application/pdf" multiple data-action="photo-recette" hidden></label>
      <button class="btn" data-action="editer-recette">✍️ Écrire une recette</button></div>
    ${miennes.length ? `<section class="rayon"><h2>Nos recettes <span class="compte">${miennes.length}</span></h2><div class="liste">${miennes.map(carte).join('')}</div></section>`
      : `<div class="carte info"><h2>📖 Garde tes recettes ici</h2>
        <p>Prends en photo une recette (livre, fiche, carnet, capture d'écran) : l'IA la recopie, tu vérifies, et elle est gardée ici pour toute la famille.</p>
        <p class="discret">Tes recettes entrent ensuite dans les menus et les idées, comme celles de l'appli, en passant un peu devant.</p></div>`}
    <details class="rayon"><summary><h2>Recettes de l'appli <span class="compte">${RECETTES.length}</span></h2></summary>
      <div class="liste">${RECETTES.map(carte).join('')}</div></details>`;
}
let numLigneRecette = 0;
function ligneIngredient(x = {}) {
  const k = numLigneRecette++;
  return `<fieldset class="produit ingr" data-k="${k}">
    <div class="ligne"><input name="n-${k}" value="${esc(x.nom || '')}" placeholder="Ingrédient" aria-label="Ingrédient" data-auto-ingr="${k}">
      <button type="button" class="icone" aria-label="Retirer cet ingrédient" data-action="retirer-ingr">✕</button></div>
    <div class="ligne">${choixIngredient(`i-${k}`, x.i, `data-ingr="${k}"`)}
      <input name="q-${k}" type="number" step="any" min="0" value="${x.q ?? ''}" placeholder="?" aria-label="Quantité" class="court">
      <span class="unite" id="u-${k}">${esc(ING[x.i]?.unite || '')}</span></div>
    <input name="t-${k}" value="${esc(x.texte || '')}" placeholder="Quantité écrite (ex. 2 c. à soupe)" aria-label="Quantité écrite">
  </fieldset>`;
}
// brouillon : recette lue par l'IA (quantités pour toutes les portions)
function editerRecette(id, brouillon) {
  const r = id && E.recettes.find(x => x.id === id);
  const portions = r?.portions || brouillon?.portions || 4;
  const ingr = r ? [...r.ing.map(x => ({ nom: x.nom || ING[x.i]?.nom, i: x.i, q: x.q ? Math.round(x.q * portions * 100) / 100 : null, texte: x.texte })),
      ...(r.autres || []).map(a => ({ nom: a.nom, texte: a.texte }))]
    : (brouillon?.ingredients || []).map(x => ({ nom: x.nom, i: ING[x.i] ? x.i : detecter(x.nom || ''), q: x.q ?? null, texte: x.texte }));
  const d = r || brouillon || {};
  ouvrir(`<h2>${r ? 'Modifier la recette' : brouillon ? '📖 Recette lue' : '✍️ Nouvelle recette'}</h2>
    ${brouillon ? '<p class="discret">Vérifie ce que l\'IA a lu. Les ingrédients reconnus servent aux menus, à la liste de courses et au stock.</p>' : ''}
    <form data-form="recette" data-id="${r ? r.id : ''}" class="grille">
      <label>Nom <input name="nom" required value="${esc(d.nom || '')}" autocomplete="off"></label>
      <div class="ligne"><label>Temps (min) <input name="temps" type="number" min="1" value="${d.temps || 30}"></label>
        <label>Pour (personnes) <input name="portions" type="number" min="1" value="${portions}"></label></div>
      <fieldset><legend>Style, pour les menus</legend>
        <label class="case"><input type="checkbox" name="leger" ${d.leger ? 'checked' : ''}> 🥗 Plat léger</label>
      </fieldset>
      <h3>Ingrédients <span class="discret">(quantités pour ce nombre de personnes)</span></h3>
      <div id="ingredients-recette" class="grille">${(ingr.length ? ingr : [{}]).map(ligneIngredient).join('')}</div>
      <button type="button" class="lien" data-action="ajouter-ingr">＋ Ajouter un ingrédient</button>
      <label>À avoir au placard <input name="placard" value="${esc((d.placard || []).map(p => ING[p]?.nom ? minus(ING[p].nom) : p).join(', '))}" placeholder="sel, poivre, huile…"></label>
      <label>Étapes <span class="discret">(une par ligne)</span><textarea name="etapes" rows="8">${esc((d.etapes || []).join('\n'))}</textarea></label>
      <div class="barre collante-modale"><button type="button" class="btn" data-action="fermer">Annuler</button>
      <button class="btn principal">${r ? 'Enregistrer' : 'Garder la recette'}</button></div></form>`);
}
async function importerRecette(fichiers) {
  fichiers = fichiers.filter(f => f.type.startsWith('image/') || f.type === 'application/pdf');
  if (!fichiers.length) return toast('Aucune photo reçue.');
  if (!E.reglages.cleApi) {
    return ouvrir(`<h2>📖 Photo reçue</h2><p>Pour lire une recette, l'appli a besoin d'une clé API Anthropic (quelques centimes par recette).</p>
      <p class="discret">Crée-la sur console.anthropic.com, puis colle-la dans l'onglet Foyer. Tu peux aussi l'écrire à la main.</p>
      <div class="barre"><button class="btn principal" data-action="onglet-fermer" data-o="foyer">Aller dans Foyer</button><button class="btn" data-action="editer-recette">✍️ Écrire</button></div>`);
  }
  ouvrir(`<h2>📖 Lecture de la recette…</h2><p class="discret">Quelques secondes : l'IA recopie le texte et repère les ingrédients.</p>`);
  try {
    const brouillon = await lireRecette({ cle: E.reglages.cleApi, fichiers,
      ingredients: INGREDIENTS.map(i => ({ id: i.id, nom: i.nom, unite: i.unite })) });
    editerRecette(null, brouillon);
  } catch (e) {
    ouvrir(`<h2>Oups</h2><p>${esc(messageErreurIA(e, 'La recette n\'a pas pu être lue.'))}</p><div class="barre"><button class="btn" data-action="fermer">Fermer</button></div>`);
  }
}

const formaterCode = c => (c || '').match(/.{1,4}/g)?.join('-') || '';
function lienInvitation(code) { return `${location.origin}${location.pathname}?foyer=${encodeURIComponent(code)}`; }
function vuePartage() {
  if (!sync) return '';
  const f = sync.foyer();
  if (!f) {
    return `<section class="carte"><h2>👨‍👩‍👧 Partage familial</h2>
      <p class="discret">Stock, menus et liste de courses partagés entre les téléphones du foyer : ce que l'un scanne ou range apparaît chez les autres.</p>
      <div class="barre"><button class="btn principal" data-action="creer-foyer">Créer le foyer partagé</button></div>
      <form data-form="rejoindre" class="ligne"><input name="code" placeholder="Code reçu : XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters"><button class="btn">Rejoindre</button></form></section>`;
  }
  const libelle = { ok: '🟢 Synchronisé', 'hors-ligne': '🟠 Hors ligne : synchro au retour du réseau', erreur: '🔴 Synchro en échec, nouvel essai bientôt' }[etatSync] || '';
  return `<section class="carte"><h2>👨‍👩‍👧 Partage familial</h2>
    <p>Code du foyer : <b class="code">${esc(formaterCode(f.code))}</b></p>
    <p class="discret">${libelle}</p>
    <div class="barre"><button class="btn principal" data-action="inviter">📤 Inviter quelqu'un</button>
    <button class="btn danger" data-action="quitter-foyer">Quitter</button></div></section>`;
}
function confirmerRejoindre(code) {
  const vide = !E.stock.length && !E.personnes.length && !E.menu;
  ouvrir(`<h2>👨‍👩‍👧 Rejoindre le foyer</h2><p>Code : <b class="code">${esc(formaterCode(code.toUpperCase().replace(/[^A-Z0-9]/g, '')))}</b></p>
    ${vide ? '' : '<p class="alerte">⚠ Le stock, les personnes et les menus de ce téléphone seront remplacés par ceux du foyer.</p>'}
    <div class="barre"><button class="btn" data-action="fermer">Annuler</button>
    <button class="btn principal" data-action="rejoindre" data-code="${esc(code)}">Rejoindre</button></div>`);
}

function vueFoyer() {
  const R = E.reglages;
  const personnes = E.personnes.map(p => `<button class="carte personne" data-action="editer-personne" data-id="${p.id}">
      <h3>${esc(p.nom)}</h3><p class="meta">${REGIMES[p.regime || 'tout']}${p.allergies?.length ? ' · allergies : ' + p.allergies.map(a => ALLERGENES[a]).join(', ') : ''}</p>
      ${p.aime?.length ? `<p>❤ ${esc(p.aime.join(', '))}</p>` : ''}${p.naimePas?.length ? `<p>✗ ${esc(p.naimePas.join(', '))}</p>` : ''}</button>`).join('');
  return `<section><h2>Qui mange ?</h2>${personnes || '<p class="discret">Personne pour l\'instant.</p>'}
      <button class="btn" data-action="editer-personne">＋ Ajouter une personne</button></section>
    ${vuePartage()}
    <section class="carte"><h2>Endroits de rangement</h2>
      <p class="discret">Cellier, deuxième congélateur, cave… Le type sert aux dates : au congélateur, la date est estimée à 6 mois.</p>
      <div class="grille">${E.lieux.map(l => `<div class="ligne lieu">
        <input value="${esc(l.nom)}" data-lieu="${l.id}" data-champ="nom" aria-label="Nom de l'endroit" autocomplete="off">
        <select data-lieu="${l.id}" data-champ="type" aria-label="Type d'endroit" class="court-lieu">${Object.entries(TYPES_LIEU).map(([k, t]) =>
          `<option value="${k}" ${k === l.type ? 'selected' : ''}>${t.icone} ${t.nom}</option>`).join('')}</select>
        <button type="button" class="icone" aria-label="Supprimer ${esc(l.nom)}" data-action="suppr-lieu" data-id="${l.id}">✕</button></div>`).join('')}</div>
      <form data-form="lieu" class="ligne"><input name="nom" placeholder="Nouvel endroit : cellier, congélateur de la grange…" autocomplete="off" required>
        <select name="type" class="court-lieu">${Object.entries(TYPES_LIEU).map(([k, t]) => `<option value="${k}">${t.icone} ${t.nom}</option>`).join('')}</select>
        <button class="btn">Ajouter</button></form></section>
    <section class="carte"><h2>🍽️ Produits du quotidien</h2>
      <p class="discret">Ce qu'on mange au fil des jours n'est pas suivi dans les réserves : rien à noter quand on en prend.
        Si un menu en a besoin, il passe dans la liste de courses et, à l'import du ticket, la quantité utile est gardée pour la recette.</p>
      ${R.quotidien.length ? `<div class="puces">${[...R.quotidien].sort((a, b) => a.nom.localeCompare(b.nom)).map(q => `<span class="puce">${esc(q.nom)}
        <button type="button" class="icone" aria-label="Suivre à nouveau ${esc(q.nom)}" data-action="oublier-quotidien" data-cle="${esc(q.cle)}">✕</button></span>`).join('')}</div>`
        : '<p class="discret">Aucun pour l\'instant : coche « Du quotidien » sur une ligne de ticket, ou depuis un produit du stock.</p>'}</section>
    <section class="carte"><h2>🗂️ Menus gardés</h2>
      <p class="discret">Pour remettre un ancien menu, ou garder celui en cours sous un nom.</p>
      <button class="btn" data-action="menus-gardes">Voir les menus gardés</button></section>
    <section class="carte"><h2>Réglages des menus</h2>
      <form data-form="reglages" class="grille">
        <label>Nombre de jours <select name="jours">${[3, 4, 5, 7, 10, 14].map(n => `<option ${n === R.jours ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
        <label>Temps max par plat <select name="tempsMax">${[15, 20, 25, 30, 45].map(n => `<option value="${n}" ${n === R.tempsMax ? 'selected' : ''}>${n} min</option>`).join('')}</select></label>
        <label>Couverts <input name="couverts" type="number" min="0" max="20" value="${R.couverts || ''}" placeholder="${E.personnes.length || 2} (auto)"></label>
        <fieldset><legend>Repas</legend>
          <label class="case"><input type="checkbox" name="midi" ${R.repas.includes('midi') ? 'checked' : ''}> Midi</label>
          <label class="case"><input type="checkbox" name="soir" ${R.repas.includes('soir') ? 'checked' : ''}> Soir</label></fieldset>
      </form></section>
    <section class="carte"><h2>Recettes par IA (optionnel)</h2>
      <p class="discret">Avec une clé API Anthropic, l'IA invente des recettes rapides avec tes restes (quelques centimes par demande). La clé reste sur cet appareil.</p>
      <form data-form="cle" class="ligne"><input name="cle" type="password" placeholder="sk-ant-…" value="${esc(R.cleApi)}" autocomplete="off"><button class="btn">Enregistrer</button></form></section>
    <section class="carte"><h2>Sauvegarde</h2>
      <p class="discret">Les données restent sur cet appareil. Exporte-les pour les garder ou les passer sur un autre téléphone.</p>
      <div class="barre"><button class="btn" data-action="exporter">⬇ Exporter</button>
      <label class="btn">⬆ Importer<input type="file" accept="application/json" data-action="importer" hidden></label></div></section>
    <p class="discret">Au fourneau, version ${VERSION}</p>`;
}

/* ---------- Modales ---------- */
const modale = document.getElementById('modale');
const contenu = document.getElementById('modale-contenu');
function ouvrir(html) { contenu.innerHTML = html; if (!modale.open) modale.showModal(); }
function fermer() { if (modale.open) modale.close(); }
modale.addEventListener('close', () => { if (arretScanner) { arretScanner(); arretScanner = null; } });
modale.addEventListener('click', e => { if (e.target === modale) fermer(); });

function htmlRecette({ nom, temps, lignes, etapes, placard = [], alertes = [] }, bouton) {
  const v = aVerifier({ ing: lignes.filter(l => l.i), placard });
  const verif = v ? `<p class="alerte">🔎 À vérifier sur l'étiquette (allergies de ${esc(v.qui.join(', '))}) : ${esc(v.ids.map(i => minus(ING[i].nom)).join(', '))}. La composition change selon la marque.</p>` : '';
  const d = dispo();
  const ings = lignes.map(l => {
    const ing = ING[l.i] || { nom: l.nom, unite: '' };
    const ok = d[l.i] ? '<span class="ok">✓</span>' : '<span class="ko">○</span>';
    return `<li>${ok} ${esc(ing.nom)} <b>${l.texte ? esc(l.texte) : fmtQ(l.q || null, ing.unite)}</b></li>`;
  }).join('');
  return `<h2>${esc(nom)}</h2><p class="meta">⏱ ${esc(temps)} min · ${nbCouverts()} personne${nbCouverts() > 1 ? 's' : ''}</p>
    ${alertes.map(a => `<p class="alerte">⚠ ${esc(a)}</p>`).join('')}${verif}
    <h3>Ingrédients</h3><ul class="ingredients">${ings}</ul>
    ${placard.length ? `<p class="discret">Placard : ${placard.map(p => esc(minus(ING[p]?.nom || p))).join(', ')}</p>` : ''}
    <h3>Étapes</h3><ol>${etapes.map(e => `<li>${esc(e)}</li>`).join('')}</ol>
    <div class="barre">${bouton || ''}<button class="btn" data-action="fermer">Fermer</button></div>`;
}
function lignesRecette(r, n) {
  const pour = r.portions && r.portions !== n ? ` (pour ${r.portions})` : '';
  return [...r.ing.map(x => ({ i: x.i, q: x.q ? x.q * n : null, texte: x.q ? undefined : x.texte })),
    ...(r.autres || []).map(a => ({ i: null, nom: a.nom, texte: (a.texte || '') + pour }))];
}
function voirRecette(id, ji, m) {
  const r = recette(id), n = nbCouverts();
  if (!r) return toast('Cette recette n\'existe plus.');
  const fait = ji != null && E.menu.jours[ji].cuisine?.[m];
  const bouton = ji == null ? (r.perso ? `<button class="btn danger" data-action="suppr-recette" data-id="${r.id}">Supprimer</button>
      <button class="btn" data-action="editer-recette" data-id="${r.id}">✏️ Modifier</button>` : '') : fait
    ? `<button class="btn" data-action="annuler-cuisine" data-j="${ji}" data-m="${m}">Pas encore cuisiné</button>`
    : `<button class="btn principal" data-action="cuisine" data-j="${ji}" data-m="${m}">C'est cuisiné ✓</button>`;
  ouvrir(htmlRecette({ ...r, lignes: lignesRecette(r, n), alertes: avisRecette(r).alertes }, bouton));
}
/* ---------- Composer les menus : placards et registres ---------- */
function choixComposer(form) {
  const f = new FormData(form);
  return { placards: f.get('placards') === 'oui', registres: f.getAll('registre').filter(k => REGISTRES[k]) };
}
function texteComposer(o) {
  const n = candidats(false, o.registres).length, repas = E.reglages.jours * E.reglages.repas.length;
  if (!n && o.registres.includes('equilibre') && o.registres.includes('rapide')) return '⚠ « Équilibré » (30 à 45 min) et « Rapide » (20 min) ne vont pas ensemble : garde l\'un des deux.';
  if (!n) return '⚠ Aucune recette ne correspond : décoche un style ou augmente le temps maximum dans Foyer.';
  return `${n} recette${n > 1 ? 's' : ''} possible${n > 1 ? 's' : ''} pour ${repas} repas${n < repas ? ' : certaines reviendront' : ''}.`;
}
function composerMenus() {
  const o = optionsMenu();
  ouvrir(`<h2>Composer les menus</h2><form data-form="composer" class="grille">
    <fieldset><legend>Mes placards</legend>
      <label class="case"><input type="radio" name="placards" value="oui" ${o.placards ? 'checked' : ''}> 🏠 En tenir compte</label>
      <label class="case"><input type="radio" name="placards" value="non" ${o.placards ? '' : 'checked'}> ✨ Ne pas en tenir compte</label>
      <p class="discret">Cela joue sur le choix des plats. La liste de courses retire toujours ce que tu as déjà.</p></fieldset>
    <fieldset><legend>Style de repas (rien de coché : tous)</legend>
      ${Object.entries(REGISTRES).map(([k, g]) => `<label class="case"><input type="checkbox" name="registre" value="${k}" ${o.registres.includes(k) ? 'checked' : ''}> <span>${g.nom} <span class="discret">${g.aide}</span></span></label>`).join('')}</fieldset>
    <p id="nb-composer" class="discret" aria-live="polite">${texteComposer(o)}</p>
    ${E.menu ? '<p class="discret">Le menu actuel sera gardé dans 🗂️ Menus gardés : tu pourras le remettre.</p>' : ''}
    <div class="barre"><button type="button" class="btn" data-action="fermer">Annuler</button><button class="btn principal">Composer</button></div></form>`);
}
/* ---------- Jours à la maison ---------- */
function choisirJours() {
  const auj = aujourdhui(), fin = [jourPlus(auj, 20), E.menu?.jours.at(-1)?.date || ''].sort().at(-1);
  const moments = MOMENTS.filter(m => E.reglages.repas.includes(m)), lignes = [];
  for (let d = auj; d <= fin; d = jourPlus(d, 1)) {
    const h = E.reglages.hors?.[d];
    lignes.push(`<fieldset class="jour-maison"><div class="ligne-jour"><b>${nomJour(d, 'short')}</b>${moments.map(m =>
      `<label class="case"><input type="checkbox" name="${m}-${d}" ${h?.m.includes(m) ? '' : 'checked'}> ${m}</label>`).join('')}</div>
      <input name="note-${d}" value="${esc(h?.note || '')}" placeholder="Facultatif : réveillon chez Mamie…" aria-label="Note pour ${nomJour(d)}" autocomplete="off" maxlength="60"></fieldset>`);
  }
  ouvrir(`<h2>📅 Nos jours à la maison</h2>
    <p class="discret">Décoche les repas pris ailleurs, ou à part. Les plats prévus glissent sur les jours suivants.</p>
    <form data-form="nos-jours" data-fin="${fin}" class="grille">${lignes.join('')}
      <div class="barre collante-modale"><button type="button" class="btn" data-action="fermer">Annuler</button><button class="btn principal">Enregistrer</button></div></form>`);
}
let registresPlat = [];   // styles affichés dans « Choisir un plat », pour ce plat seulement
function choisirPlat(ji, m, regs = optionsMenu().registres) {
  registresPlat = regs;
  const d = optionsMenu().placards ? dispo() : {}, ouverts = ouvertsAutour(ji, m);
  const liste = candidats(true, regs).map(r => ({ r, s: scoreMenu(r, d, ouverts, regs) })).sort((a, b) => b.s - a.s);
  ouvrir(`<h2>Choisir un plat</h2>
    <div class="filtres" role="group" aria-label="Style du plat">${Object.entries(REGISTRES).map(([k, g]) =>
      `<button type="button" class="filtre" data-action="registre-plat" data-r="${k}" data-j="${ji}" data-m="${m}" aria-pressed="${regs.includes(k)}">${g.nom}</button>`).join('')}</div>
    <input class="recherche" placeholder="Rechercher…" data-filtre>
    ${liste.length ? '' : '<p class="discret">Aucune recette ne correspond : retire un style.</p>'}
    <div class="liste">${liste.map(({ r }) => {
      const a = avisRecette(r), f = finit(r, ouverts);
      return `<button class="article" data-action="poser" data-id="${r.id}" data-j="${ji}" data-m="${m}" data-nom="${esc(norm(r.nom))}">
        <span class="nom">${esc(r.nom)}</span><span class="meta">⏱ ${r.temps} min${a.alertes.length ? ' · ⚠' : ''}${a.fans.length ? ' · ❤' : ''}${f.length ? ' · ♻️ finit ' + esc(f.map(i => minus(ING[i].nom)).join(', ')) : ''}</span></button>`;
    }).join('')}</div>
    <div class="barre"><button class="btn" data-action="hasard" data-j="${ji}" data-m="${m}" ${liste.length ? '' : 'disabled'}>🎲 Au hasard</button><button class="btn" data-action="fermer">Annuler</button></div>`);
}
// Mêmes groupes que le stock trié par type, par ordre alphabétique, « Autre… » à la fin.
function groupesIngredients() {
  const autre = i => i.nom.startsWith('Autre');
  return Object.entries(TYPES).map(([t, nom]) => [nom, INGREDIENTS.filter(i => i.type === t)
    .sort((a, b) => autre(a) - autre(b) || a.nom.localeCompare(b.nom, 'fr'))]).filter(([, is]) => is.length);
}
// Le menu du téléphone ne sait pas replier ses groupes : le select garde la valeur et l'affiche,
// un bouton transparent posé dessus ouvre notre fenêtre de choix.
function choixIngredient(name, sel, attributs = '') {
  return `<span class="choix-ing"><select name="${name}" ${attributs} inert tabindex="-1"><option value="">— non classé —</option>${INGREDIENTS.map(i =>
    `<option value="${i.id}" ${i.id === sel ? 'selected' : ''}>${esc(i.nom)}</option>`).join('')}</select>
    <button type="button" data-action="choisir-ing" aria-haspopup="dialog" aria-label="Choisir l'ingrédient reconnu"></button></span>`;
}
const fenetreIng = Object.assign(document.createElement('dialog'), { id: 'choix-ing' });
document.body.append(fenetreIng);
fenetreIng.setAttribute('aria-labelledby', 'titre-choix');
fenetreIng.addEventListener('click', e => { if (e.target === fenetreIng) fenetreIng.close(); });
let selectIng = null;
function ouvrirChoixIng(select) {
  selectIng = select;
  const ligne = (id, nom) => `<button type="button" class="${id === select.value ? 'actif' : ''}" ${id === select.value ? 'aria-current="true"' : ''}
    data-action="prendre-ing" data-id="${id}">${esc(nom)}</button>`;
  fenetreIng.innerHTML = `<h2 id="titre-choix">Choisir l'ingrédient</h2>
    <input id="cherche-ing" type="search" placeholder="🔍 Chercher (ex. clémentine)" aria-label="Chercher un ingrédient" autocomplete="off">
    ${groupesIngredients().map(([g, is]) => { const ici = is.some(i => i.id === select.value); return `<details class="groupe-ing" ${ici ? 'open data-ici="1"' : ''}>
      <summary>${g} <span class="discret">${is.length}</span></summary>${is.map(i => ligne(i.id, i.nom)).join('')}</details>`; }).join('')}
    <p class="discret" id="rien-ing" hidden>Rien trouvé. Choisis « Autre… » dans un groupe, ou « Non classé ».</p>
    <div class="barre collante-modale"><button type="button" class="btn" data-action="prendre-ing" data-id="">Non classé</button>
      <button type="button" class="btn" data-action="fermer-ing">Annuler</button></div>`;
  fenetreIng.showModal();
  fenetreIng.scrollTop = 0;
  (fenetreIng.querySelector('.actif') || fenetreIng.querySelector('summary')).focus();   // pas la recherche : le clavier cacherait la liste
}
function filtrerIng(texte) {
  const q = norm(texte), trouve = q && detecter(texte);
  let n = 0;
  for (const d of fenetreIng.querySelectorAll('details')) {
    let visibles = 0;
    for (const b of d.querySelectorAll('button')) {
      const i = ING[b.dataset.id];
      const ok = !q || i.id === trouve || [norm(i.nom), ...i.debut, ...i._mots].some(m => (' ' + m).includes(' ' + q));
      b.hidden = !ok; if (ok) visibles++;
    }
    d.hidden = !visibles; d.open = q ? visibles > 0 : !!d.dataset.ici; n += visibles;
  }
  document.getElementById('rien-ing').hidden = n > 0;
}
function editerStock(id, prerempli) {
  const s = (id && E.stock.find(x => x.id === id)) || { nom: '', ing: null, q: '', u: 'pièce', peremption: '', ...prerempli };
  if (!id && s.nom) s.lieu ||= lieuParDefaut(s.ing, s.nom);
  const unites = ['g', 'ml', 'pièce', 'tranche', 'gousse'];
  ouvrir(`<h2>${id ? 'Modifier' : 'Ajouter au stock'}</h2>
    <form data-form="stock" data-id="${id || ''}" class="grille">
      ${s.code ? `<p class="discret">Code ${esc(s.code)}${s.marque ? ' · ' + esc(s.marque) : ''}</p>` : ''}
      <input type="hidden" name="code" value="${esc(s.code || '')}">
      <label>Produit <input name="nom" required value="${esc(s.nom)}" autocomplete="off" data-auto-ing></label>
      <label>Ingrédient reconnu ${choixIngredient('ing', s.ing)}</label>
      <div class="ligne"><label>Quantité <input name="q" type="number" step="any" min="0" value="${s.q ?? ''}" placeholder="?"></label>
      <label>Unité <select name="u">${unites.map(u => `<option ${u === s.u ? 'selected' : ''}>${u}</option>`).join('')}</select></label></div>
      <div class="ligne"><label>Rangé au <select name="lieu">${optionsLieux(s.lieu, '—')}</select></label>
      <label>À consommer avant <input name="peremption" type="date" value="${s.peremption || ''}"></label></div>
      ${id ? boutonsNiveau(s) : ''}
      ${id && !s.pourMenus ? `<button type="button" class="lien" data-action="quotidien-stock" data-id="${id}">🍽️ C'est du quotidien : ne plus le suivre dans les réserves</button>` : ''}
      <div class="barre">${id ? '<button type="button" class="btn danger" data-action="suppr-stock" data-id="' + id + '">Supprimer</button>' : ''}
        <button type="button" class="btn" data-action="fermer">Annuler</button><button class="btn principal">Enregistrer</button></div>
    </form>`);
}
function editerPersonne(id) {
  const p = (id && E.personnes.find(x => x.id === id)) || { nom: '', regime: 'tout', allergies: [], aime: [], naimePas: [] };
  ouvrir(`<h2>${id ? esc(p.nom) : 'Nouvelle personne'}</h2>
    <form data-form="personne" data-id="${id || ''}" class="grille">
      <label>Prénom <input name="nom" required value="${esc(p.nom)}" autocomplete="off"></label>
      <label>Régime <select name="regime">${Object.entries(REGIMES).map(([k, v]) => `<option value="${k}" ${k === p.regime ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
      <fieldset><legend>Allergies / intolérances</legend><div class="cases">${Object.entries(ALLERGENES).map(([k, v]) =>
        `<label class="case"><input type="checkbox" name="allergie" value="${k}" ${p.allergies.includes(k) ? 'checked' : ''}> ${v}</label>`).join('')}</div></fieldset>
      <label>Adore <input name="aime" value="${esc(p.aime.join(', '))}" placeholder="pâtes, poulet, fromage…"></label>
      <label>N'aime pas <input name="naimePas" value="${esc(p.naimePas.join(', '))}" placeholder="champignons, poisson…"></label>
      <p class="discret">Sépare par des virgules. Les allergies et le régime sont strictement respectés, les goûts orientent les choix.</p>
      <div class="barre">${id ? `<button type="button" class="btn danger" data-action="suppr-personne" data-id="${id}">Retirer</button>` : ''}
        <button type="button" class="btn" data-action="fermer">Annuler</button><button class="btn principal">Enregistrer</button></div>
    </form>`);
}
let modeScan = 'ajout';
async function scanner(mode = 'ajout') {
  modeScan = mode;
  ouvrir(`<h2>${mode === 'retrait' ? '➖ Scanner pour retirer du stock' : 'Scanner'}</h2><div class="scan"><video playsinline muted></video><div class="viseur"></div></div>
    <p class="discret" id="scan-etat">Vise le code-barres du produit…</p>
    <form data-form="code" class="ligne"><input name="code" inputmode="numeric" placeholder="ou tape le code" autocomplete="off"><button class="btn">OK</button></form>
    <div class="barre"><label class="btn">📸 Photo du code<input type="file" accept="image/*" capture="environment" data-action="photo-code" hidden></label>
    <button class="btn" data-action="fermer">Fermer</button></div>`);
  try {
    arretScanner = await ouvrirScanner(contenu.querySelector('video'), code => { arretScanner = null; traiterCode(code); });
  } catch (e) {
    const etat = document.getElementById('scan-etat');
    if (etat) etat.textContent = 'Caméra indisponible (il faut une connexion https ou localhost). Utilise la photo ou tape le code.';
  }
}
async function traiterCode(code) {
  if (modeScan === 'retrait') return retirerCode(code);
  ouvrir(`<p>Recherche du produit ${esc(code)}…</p>`);
  let p = null;
  try { p = await produitOFF(code); } catch { /* hors ligne */ }
  const quantite = analyserQuantite(p?.quantite);
  const nom = p?.nom || '';
  const ing = detecter(nom) || (p?.categories ? detecter(p.categories) : null);
  editerStock(null, { code, marque: p?.marque, nom, ing, q: quantite?.q ?? '', u: quantite?.u || (ing ? ING[ing].unite : 'pièce') });
  if (!p) toast('Produit inconnu : complète le nom à la main');
}
/* ---------- Retrait du stock par scan ---------- */
const parDate = (a, b) => (a.peremption || '9999').localeCompare(b.peremption || '9999');
const descStock = s => [s.niveau ? texteNiveau(s) : s.q == null || s.q === '' ? '' : fmtQ(+s.q, s.u), nomLieu(s.lieu),
  s.peremption ? new Date(s.peremption + 'T12:00').toLocaleDateString('fr-FR') : ''].filter(Boolean).join(' · ');
const finRetrait = `<div class="barre"><button class="btn" data-action="fermer">Terminé</button>
  <button class="btn principal" data-action="scanner-retrait">📷 Scanner le suivant</button></div>`;
async function retirerCode(code) {
  const memes = E.stock.filter(s => s.code === code).sort(parDate);
  if (memes.length) return proposerRetrait(memes[0].id, memes.length);
  // Produit ajouté sans code (photo, ticket, ajout rapide) : on cherche par ingrédient ou par nom.
  ouvrir(`<p>Recherche du produit ${esc(code)}…</p>`);
  let p = null;
  try { p = await produitOFF(code); } catch { /* hors ligne */ }
  const ing = p ? detecter(p.nom || '') || (p.categories ? detecter(p.categories) : null) : null;
  const nomP = norm(p?.nom || '');
  const candidats = E.stock.filter(s => (ing && s.ing === ing) || (nomP && (norm(s.nom).includes(nomP) || nomP.includes(norm(s.nom))))).sort(parDate);
  if (!candidats.length) {
    return ouvrir(`<h2>Pas dans le stock</h2><p>${p?.nom ? `« ${esc(p.nom)} » n'est` : 'Ce produit n\'est'} pas dans ton stock.</p>${finRetrait}`);
  }
  if (candidats.length === 1) return proposerRetrait(candidats[0].id, 1, code);
  ouvrir(`<h2>Lequel retirer ?</h2><p class="discret">${p?.nom ? esc(p.nom) : 'Produit scanné'} : plusieurs produits ressemblent.</p>
    <div class="liste">${candidats.map(s => `<button class="article" data-action="retirer-choix" data-id="${s.id}" data-code="${esc(code)}">
      <span class="nom">${esc(s.nom)}</span><span class="pour">${esc(descStock(s))}</span></button>`).join('')}</div>
    <div class="barre"><button class="btn" data-action="fermer">Annuler</button></div>`);
}
// La viande va au frigo ou au congélateur selon les jours : on demande à chaque fois.
function demanderViandes(items) {
  const viandes = items.filter(s => ING[s.ing]?.cat === 'viande' && !lieuDe(s.lieu) && E.stock.includes(s));
  const lieux = E.lieux.filter(l => l.type === 'frais' || l.type === 'congel');
  if (!viandes.length || !lieux.length) return;
  const frigo = lieuDeType('frais');
  ouvrir(`<h2>🥩 Où ranges-tu la viande ?</h2><form data-form="ranger-viandes" class="grille">
    ${viandes.map(s => `<fieldset><legend>${esc(s.nom)}</legend>${lieux.map(l => `<label class="case"><input type="radio" name="l-${s.id}" value="${l.id}"
      ${l.id === frigo && ['jambon', 'lardons', 'chorizo'].includes(s.ing) ? 'checked' : ''}> ${esc(nomLieu(l.id))}</label>`).join('')}</fieldset>`).join('')}
    <p class="discret">Au congélateur, la date est estimée à ${MOIS_CONGEL} mois à partir d'aujourd'hui.</p>
    <div class="barre"><button type="button" class="btn" data-action="fermer">Plus tard</button><button class="btn principal">Ranger</button></div></form>`);
}
function proposerFin(id) {
  const s = E.stock.find(x => x.id === id);
  if (!s) return;
  const deja = dansCourses(s.nom);
  ouvrir(`<h2>${esc(s.nom)} : terminé ?</h2>
    <p class="discret">${deja ? 'Il est déjà sur ta liste de courses 🛒. Il va juste sortir des réserves.' : 'Il va sortir des réserves.'}</p>
    <div class="grille">${deja ? '' : `<button class="btn principal" data-action="fini" data-id="${s.id}" data-racheter="1">🛒 Terminé, à racheter</button>`}
      <button class="btn ${deja ? 'principal' : ''}" data-action="fini" data-id="${s.id}">✅ Terminé</button>
      ${s.niveau ? `<button class="btn" data-action="plein" data-id="${s.id}">⚪ Non, il est plein</button>` : ''}
      <button class="btn" data-action="fermer">Annuler</button></div>`);
}
function proposerRetrait(id, nb = 1, code = '') {
  const s = E.stock.find(x => x.id === id);
  if (!s) return;
  const aQuantite = s.q != null && s.q !== '';
  ouvrir(`<h2>➖ ${esc(s.nom)}</h2>
    <p class="discret">${esc(descStock(s))}${nb > 1 ? ` · ${nb} en stock, on retire celui qui périme en premier` : ''}</p>
    <form data-form="retrait" data-id="${s.id}" data-code="${esc(code)}" class="grille">
      ${aQuantite ? `<label>Quantité utilisée <span class="ligne"><input name="q" type="number" step="any" min="0" value="${+s.q}">
        <span>${esc(s.u)}</span></span></label><p class="discret">Laisse la quantité entière si tu as tout pris.</p>` : ''}
      <label class="case"><input type="checkbox" name="racheter"> 🛒 L'ajouter aussi à la liste de courses</label>
      ${boutonsNiveau(s)}
      <div class="barre"><button type="button" class="btn" data-action="editer-stock" data-id="${s.id}">✏️ Modifier</button>
      <button type="button" class="btn" data-action="fermer">Annuler</button>
      <button class="btn principal">Retirer du stock</button></div></form>`);
}
function analyserQuantite(s) {
  if (!s) return null;
  s = s.toLowerCase().replace(',', '.');
  let mult = 1, m = s.match(/(\d+)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(kg|g|cl|ml|l)\b/);
  if (m) { mult = +m[1]; s = m[2] + ' ' + m[3]; }
  m = s.match(/(\d+(?:\.\d+)?)\s*(kg|g|cl|ml|l)\b/);
  if (!m) { m = s.match(/^(\d+)/); return m ? { q: +m[1], u: 'pièce' } : null; }
  let q = +m[1] * mult, u = m[2];
  if (u === 'kg') { q *= 1000; u = 'g'; }
  if (u === 'l') { q *= 1000; u = 'ml'; }
  if (u === 'cl') { q *= 10; u = 'ml'; }
  return { q, u };
}

async function demanderIA() {
  const libre = choixIdees.source === 'libre', reste = libre ? {} : baseIdees();
  ouvrir(`<h2>✨ L'IA cuisine…</h2><p class="discret">Quelques secondes${libre ? '' : ', elle regarde ce que tu as'}.</p>`);
  try {
    ideesIA = await recettesIA({
      cle: E.reglages.cleApi,
      reste: Object.entries(reste).map(([id, k]) => ({ id, nom: ING[id].nom, quantite: k.q == null ? 'quantité inconnue' : fmtQ(k.q, ING[id].unite), jours: Number.isFinite(k.urgence) ? k.urgence : null })),
      interdits: INGREDIENTS.filter(i => interdit(i.id).length).map(i => i.nom),
      gouts: E.personnes.map(p => ({ nom: p.nom, regime: REGIMES[p.regime || 'tout'], allergies: (p.allergies || []).map(a => ALLERGENES[a]), aime: p.aime || [], naimePas: p.naimePas || [] })),
      couverts: nbCouverts(), tempsMax: E.reglages.tempsMax, libre, ceSoir: texteSoir(),
    });
    fermer(); rendre();
  } catch (e) {
    ouvrir(`<h2>Oups</h2><p>${esc(messageErreurIA(e, 'L\'IA n\'a pas répondu.'))}</p><div class="barre"><button class="btn" data-action="fermer">Fermer</button></div>`);
  }
}
function messageErreurIA(e, defaut) {
  if (e?.status === 401) return 'La clé API est refusée. Vérifie-la dans l\'onglet Foyer.';
  if (e?.status === 402 || /credit|billing/i.test(e?.message || '')) return 'Le crédit de la clé API est épuisé. Recharge-le sur console.anthropic.com.';
  if (e?.status === 429 || e?.status >= 500) return 'L\'IA est très demandée en ce moment. Réessaie dans une minute.';
  if (e instanceof TypeError) return 'Pas de connexion internet ?';
  return e?.message && !e.status ? e.message : defaut;
}

/* ---------- Import de tickets de caisse ---------- */
let ticketLu = null;
let fichiersEnAttente = null;
const SEUIL_INVENTAIRE = 20;
let modeLecture = 'ticket';
async function importerTicket(fichiers, conseilVu = false, mode = 'ticket') {
  const photos = mode === 'photos';
  fichiers = fichiers.filter(f => f.type.startsWith('image/') || (!photos && f.type === 'application/pdf'));
  if (!fichiers.length) return toast(photos ? 'Aucune photo reçue.' : 'Je n\'ai reçu ni image ni PDF de ticket.');
  if (!photos && !conseilVu && !E.reglages.inventaireFait && E.stock.length < SEUIL_INVENTAIRE) {
    fichiersEnAttente = fichiers;
    return ouvrir(`<h2>📋 As-tu fait l'inventaire ?</h2>
      <p>Ton stock ne contient que ${E.stock.length} produit${E.stock.length > 1 ? 's' : ''}. L'idéal est d'abord d'ajouter ce que tu as <b>déjà</b>
      (placards, frigo, congélateur) : le ticket n'ajoute que tes nouvelles courses.</p>
      <p class="discret">Sans inventaire, l'appli croira qu'il te manque des produits que tu as, et les menus comme la liste de courses seront faussés.</p>
      <label class="case"><input type="checkbox" id="inventaire-fait"> C'est fait, ne plus me le rappeler</label>
      <div class="barre"><button class="btn" data-action="inventaire-dabord">Faire l'inventaire d'abord</button>
      <button class="btn principal" data-action="importer-quand-meme">Importer le ticket</button></div>`);
  }
  if (!E.reglages.cleApi) {
    return ouvrir(`<h2>${photos ? '📸 Photos reçues' : '🧾 Ticket reçu'}</h2><p>Pour lire les ${photos ? 'photos' : 'tickets'}, l'appli a besoin d'une clé API Anthropic (quelques centimes par lecture, un peu plus pour un très long ticket).</p>
      <p class="discret">Crée-la sur console.anthropic.com, puis colle-la dans l'onglet Foyer.</p>
      <div class="barre"><button class="btn principal" data-action="onglet-fermer" data-o="foyer">Aller dans Foyer</button><button class="btn" data-action="fermer">Plus tard</button></div>`);
  }
  modeLecture = mode;
  ouvrir(`<h2>${photos ? '📸 Lecture des photos…' : '🧾 Lecture du ticket…'}</h2>
    <p class="discret" id="lecture-etat">Envoi de ${fichiers.length} fichier${fichiers.length > 1 ? 's' : ''}… Les produits vont s'afficher au fur et à mesure.</p>
    <ul class="lecture" id="lecture-liste"></ul>`);
  const etat = () => document.getElementById('lecture-etat');
  const listeEl = () => document.getElementById('lecture-liste');
  try {
    ticketLu = await (photos ? lirePhotos : lireTicket)({
      cle: E.reglages.cleApi, fichiers, ingredients: INGREDIENTS.map(i => ({ id: i.id, nom: i.nom })),
      surEntete: t => { if (etat()) etat().textContent = `${t.magasin || 'Ticket'} : lecture des produits…`; },
      surProduit: (p, i) => {
        if (etat()) etat().textContent = `${i + 1} produit${i ? 's' : ''} lu${i ? 's' : ''}…`;
        const ul = listeEl();
        if (!ul) return;
        const li = document.createElement('li');
        li.textContent = (p.alimentaire ? '✓ ' : '· ') + p.nom;
        if (!p.alimentaire) li.className = 'non-alim';
        ul.prepend(li);
      },
    });
    afficherTicket();
  } catch (e) {
    ouvrir(`<h2>Oups</h2><p>${esc(messageErreurIA(e, photos ? 'Les photos n\'ont pas pu être lues.' : 'Le ticket n\'a pas pu être lu.'))}</p><div class="barre"><button class="btn" data-action="fermer">Fermer</button></div>`);
  }
}
function afficherTicket() {
  const unites = ['g', 'ml', 'pièce', 'tranche', 'gousse'];
  const photos = modeLecture === 'photos';
  const produits = ticketLu.produits;
  const nbAlim = produits.filter(p => p.alimentaire !== false).length;
  const manques = Object.fromEntries(listeCourses().achats.filter(a => a.q).map(a => [a.id, a.q]));
  const lignes = produits.map((p, i) => {
    const lu = detecter(p.nom), ing = ING[p.ingredient] && !NOUVEAUX.includes(lu) && !NOUVEAUX_31.includes(lu) ? p.ingredient : lu;
    const u = unites.includes(p.unite) ? p.unite : (ing ? ING[ing].unite : 'pièce');
    const quot = !photos && p.alimentaire !== false && estQuotidien(cleQuotidien(ing, p.nom || p.libelle));
    const quotHtml = photos ? '' : `<label class="case quot"><input type="checkbox" name="quot-${i}" ${quot ? 'checked' : ''}>
        🍽️ Du quotidien, pas suivi${ing && manques[ing] ? ` <span class="discret">(${fmtQ(manques[ing], ING[ing].unite)} gardés pour les menus)</span>` : ''}</label>`;
    const horsCuisine = p.alimentaire === false && ING[ing]?.cat !== 'animaux';   // la nourriture des animaux se range aussi
    return `<fieldset class="produit ${horsCuisine ? 'non-alim' : ''}">
      <label class="case"><input type="checkbox" name="garder" value="${i}" ${horsCuisine ? '' : 'checked'}>
        <input name="nom-${i}" value="${esc(p.nom || p.libelle)}" aria-label="Nom du produit"></label>
      <p class="discret">${esc(p.libelle || '')}${p.estime ? ' · quantité estimée' : ''}${p.date ? ' · date lue : ' + esc(new Date(p.date + 'T12:00').toLocaleDateString('fr-FR')) : ''}</p>
      <div class="ligne">${choixIngredient(`ing-${i}`, ing)}
        <input name="q-${i}" type="number" step="any" min="0" value="${p.quantite ?? ''}" placeholder="?" aria-label="Quantité" class="court">
        <select name="u-${i}" aria-label="Unité" class="court">${unites.map(x => `<option ${x === u ? 'selected' : ''}>${x}</option>`).join('')}</select></div>
      <label class="date-produit">À consommer avant <input name="e-${i}" type="date" value="${p.date || ''}" data-imprimee="${p.date || ''}"></label>
      ${quotHtml}
    </fieldset>`;
  }).join('');
  const titre = photos ? '📸 Produits photographiés'
    : `🧾 ${esc(ticketLu.magasin || 'Ticket')}${ticketLu.date ? ' · ' + esc(new Date(ticketLu.date).toLocaleDateString('fr-FR')) : ''}`;
  ouvrir(`<h2>${titre}</h2>
    <p class="discret">${produits.length} produit${produits.length > 1 ? 's' : ''} lu${produits.length > 1 ? 's' : ''}, ${nbAlim} pour la cuisine. Vérifie, décoche ce qui ne va pas dans les réserves, puis valide.</p>
    ${photos ? '' : `<p class="discret">🍽️ « Du quotidien » : ce qu'on mange au fil des jours (jambon, yaourts, goûters…) ne va pas dans les réserves, l'appli s'en souviendra. Si un menu en a besoin, la quantité utile est gardée.</p>`}
    <form data-form="ticket" class="grille" ${photos ? '' : 'data-quot="1"'}>
      <label>Tout est rangé au <select name="lieu" data-base="${esc(ticketLu.date || '')}">${optionsLieux('', photos ? 'Choisir…' : 'Selon le produit')}</select></label>
      <p class="discret" id="note-congel" hidden>❄️ Une fois congelé, la date de l'étiquette ne compte plus : l'appli estime ${MOIS_CONGEL} mois après la date lue (ou à partir d'aujourd'hui). Modifie-la si tu connais la vraie date de congélation.</p>
      ${lignes}
      <div class="barre collante-modale"><button type="button" class="btn" data-action="fermer">Annuler</button>
      <button class="btn principal">Ajouter au stock</button></div></form>`);
}
// Au congélateur, la date de l'étiquette ne vaut plus : on estime à partir de la date lue (ou d'aujourd'hui).
function changerLieu(select) {
  const form = select.form;
  const congel = estCongel(select.value);
  if (form.dataset.form === 'ticket') {
    document.getElementById('note-congel').hidden = !congel;
    form.querySelectorAll('input[data-imprimee]').forEach(inp => {
      const lue = inp.dataset.imprimee;
      inp.value = congel ? plusMois(lue || select.dataset.base || '', MOIS_CONGEL) : lue;
    });
  } else if (form.dataset.form === 'stock' && congel) {
    form.elements.peremption.value = plusMois('', MOIS_CONGEL);
    toast(`Date estimée : congelé aujourd'hui + ${MOIS_CONGEL} mois`);
  }
}
async function partageRecu() {
  const params = new URLSearchParams(location.search);
  if (!params.has('partage')) return;
  history.replaceState(null, '', location.pathname);
  onglet = 'stock'; rendre();
  try {
    const cache = await caches.open('partage');
    const cles = await cache.keys();
    const fichiers = [];
    for (const cle of cles) {
      const r = await cache.match(cle);
      const blob = await r.blob();
      fichiers.push(new File([blob], decodeURIComponent(r.headers.get('X-Nom') || 'ticket'), { type: blob.type || r.headers.get('Content-Type') }));
      await cache.delete(cle);
    }
    if (fichiers.length) importerTicket(fichiers);
    else toast('Le partage n\'a transmis aucun fichier. Essaie avec une capture d\'écran du ticket.');
  } catch { toast('Impossible de récupérer le fichier partagé.'); }
}

function recetteIA(i) {
  const r = ideesIA[i];
  return { nom: r.nom, temps: r.temps, etapes: r.etapes || [],
    lignes: (r.ingredients || []).map(x => ({ i: ING[x.id] ? x.id : null, nom: x.nom, texte: x.quantite })) };
}

/* ---------- Actions ---------- */
const actions = {
  onglet: el => { onglet = el.dataset.o; rendre(); scrollTo(0, 0); },
  'onglet-fermer': el => { fermer(); onglet = el.dataset.o; rendre(); scrollTo(0, 0); },
  fermer: () => fermer(),
  generer: () => {
    composerMenus();
  },
  'nos-jours': () => choisirJours(),
  'registre-plat': el => {
    const k = el.dataset.r;
    choisirPlat(+el.dataset.j, el.dataset.m, registresPlat.includes(k) ? registresPlat.filter(x => x !== k) : [...registresPlat, k]);
  },
  voir: el => voirRecette(el.dataset.id, +el.dataset.j, el.dataset.m),
  changer: el => choisirPlat(+el.dataset.j, el.dataset.m),
  poser: el => { E.menu.jours[+el.dataset.j].repas[el.dataset.m] = el.dataset.id; sauver(); fermer(); rendre(); },
  hasard: el => {
    const j = E.menu.jours[+el.dataset.j], actuel = j.repas[el.dataset.m];
    const pris = new Set(E.menu.jours.flatMap(x => Object.values(x.repas)));
    // Une recette du foyer plus longue que le temps max reste possible si c'est la seule du style choisi.
    const courts = candidats(false, registresPlat), autres = (courts.length ? courts : candidats(true, registresPlat)).filter(x => x.id !== actuel);
    if (!autres.length) return toast('Pas d\'autre recette dans ce style');
    const r = choisir(autres, optionsMenu().placards ? dispo() : {}, pris, null, ouvertsAutour(+el.dataset.j, el.dataset.m), registresPlat);
    j.repas[el.dataset.m] = r.id; sauver(); fermer(); rendre();
  },
  cuisine: el => {
    const j = E.menu.jours[+el.dataset.j], m = el.dataset.m, r = recette(j.repas[m]);
    deduire(r.ing.map(x => ({ i: x.i, q: x.q * nbCouverts() })));
    (j.cuisine ||= {})[m] = true; sauver(); fermer(); rendre();
    toast('Bon appétit ! Le stock a été mis à jour.');
  },
  'annuler-cuisine': el => { delete E.menu.jours[+el.dataset.j].cuisine[el.dataset.m]; sauver(); fermer(); rendre(); },
  cocher: el => { E.coches[el.dataset.id] = el.checked; sauver(); rendre(); },
  'cocher-extra': el => { const x = E.extras.find(x => x.id === el.dataset.id); x.fait = el.checked; sauver(); rendre(); },
  'suppr-extra': el => { E.extras = E.extras.filter(x => x.id !== el.dataset.id); sauver(); rendre(); },
  ranger: () => {
    const { achats } = listeCourses();
    let n = 0;
    for (const a of achats) if (E.coches[a.id]) {
      E.stock.push({ id: uid(), nom: ING[a.id].nom, ing: a.id, q: a.q, u: ING[a.id].unite, peremption: '', lieu: lieuParDefaut(a.id) }); n++;
    }
    for (const x of E.extras.filter(x => x.fait)) {
      const ing = detecter(x.nom);
      if (ing && ING[ing].cat !== 'basique') { E.stock.push({ id: uid(), nom: x.nom, ing, q: null, u: ING[ing].unite, peremption: '', lieu: lieuParDefaut(ing, x.nom) }); n++; }
    }
    E.extras = E.extras.filter(x => !x.fait); E.coches = {};
    sauver(); rendre(); toast(`${n} article${n > 1 ? 's' : ''} rangé${n > 1 ? 's' : ''} dans le stock`);
    demanderViandes(E.stock.slice(-n || E.stock.length));
  },
  partager: async () => {
    const t = texteListe();
    try {
      if (navigator.share) await navigator.share({ text: t });
      else { await navigator.clipboard.writeText(t); toast('Liste copiée'); }
    } catch { /* partage annulé */ }
  },
  'fichier-liste': () => {
    const t = fichierListe();
    if (!t) return toast('La liste est vide : tout est coché ou déjà en stock');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['\ufeff' + t], { type: 'text/plain;charset=utf-8' }));   // marque UTF-8 : accents lisibles partout
    a.download = `liste-courses-${aujourdhui()}.txt`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    toast('Fichier enregistré dans tes téléchargements');
  },
  scanner: () => scanner(),
  'scanner-retrait': () => scanner('retrait'),
  'retirer-choix': el => proposerRetrait(el.dataset.id, 1, el.dataset.code),
  'editer-stock': el => editerStock(el.dataset.id),
  'tri-stock': el => { triStock = el.dataset.t; localStorage.setItem('au-fourneau-tri', triStock); rendre(); },
  'ranger-groupe': el => {
    // Produits du groupe : ceux de cet endroit, ou sans endroit connu pour « non précisé ».
    const id = el.dataset.groupe.slice('lieu:'.length);
    const produits = E.stock.filter(s => id ? s.lieu === id : !lieuDe(s.lieu))
      .sort((a, b) => a.nom.localeCompare(b.nom));
    ouvrir(`<h2>📦 ${id ? 'Déplacer depuis ' + esc(nomLieu(id)) : 'Ranger les produits sans endroit'}</h2>
      <form data-form="ranger-lot" class="grille">
        <label>Vers <select name="cible" required>${optionsLieux('', 'Choisir un endroit…')}</select></label>
        <p class="discret">Coche les produits à ranger à cet endroit${id ? '' : ' (tous cochés au départ)'}. Vers un congélateur, la date devient « aujourd'hui + ${MOIS_CONGEL} mois ».</p>
        <div class="cases-produits">${produits.map(s => `<label class="case"><input type="checkbox" name="id" value="${s.id}" ${id ? '' : 'checked'}>
          ${esc(s.nom)} <span class="discret">${esc(descStock({ ...s, lieu: undefined }))}</span></label>`).join('')}</div>
        <div class="barre collante-modale"><button type="button" class="btn" data-action="fermer">Annuler</button>
        <button class="btn principal">Ranger</button></div></form>`);
  },
  'voir-recette': el => voirRecette(el.dataset.id),
  'editer-recette': el => editerRecette(el.dataset.id),
  'suppr-recette': el => {
    const r = E.recettes.find(x => x.id === el.dataset.id);
    if (!r || !confirm(`Supprimer la recette « ${r.nom} » ?`)) return;
    E.recettes = E.recettes.filter(x => x !== r); sauver(); fermer(); rendre(); toast('Recette supprimée');
  },
  'ajouter-ingr': () => {
    document.getElementById('ingredients-recette').insertAdjacentHTML('beforeend', ligneIngredient());
    document.querySelector('#ingredients-recette fieldset:last-child input')?.focus();
  },
  'retirer-ingr': el => el.closest('fieldset').remove(),
  'suppr-lieu': el => {
    const l = lieuDe(el.dataset.id);
    if (!l) return;
    const concernes = E.stock.filter(s => s.lieu === l.id);
    if (concernes.length && !confirm(`Supprimer « ${l.nom} » ? ${concernes.length} produit${concernes.length > 1 ? 's passeront' : ' passera'} en « endroit non précisé ».`)) return;
    concernes.forEach(s => { s.lieu = undefined; });
    E.lieux = E.lieux.filter(x => x !== l); sauver(); rendre();
  },
  niveau: el => {
    const s = E.stock.find(x => x.id === el.dataset.id), n = NIVEAUX[el.dataset.n];
    if (!s || !n) return;
    const rachete = poserNiveau(s, el.dataset.n);
    sauver(); fermer(); rendre();
    toast(`${s.nom} : ${minus(n.nom)}${noteRangement}${rachete ? ' · ajouté à la liste de courses 🛒' : ''}`);
  },
  // Dans la liste : chaque toucher passe au niveau suivant (plein → entamé → à moitié → presque fini), puis « terminé ? ».
  jauge: el => {
    const s = E.stock.find(x => x.id === el.dataset.id);
    if (!s) return;
    if (s.niveau === 'presque') return proposerFin(s.id);
    const ordre = [null, ...Object.keys(NIVEAUX)];
    const n = ordre[(ordre.indexOf(s.niveau ?? null) + 1) % ordre.length];
    const rachete = poserNiveau(s, n);
    sauver(); rendre();
    toast(`${s.nom} : ${n ? minus(NIVEAUX[n].nom) : 'plein'}${noteRangement}${rachete ? ' · ajouté à la liste de courses 🛒' : ''}`);
  },
  'menus-gardes': () => voirMenusGardes(),
  'menu-davant': () => {
    const g = menuDavant();
    if (g && remettreMenu(g.id)) { sauver(); rendre(); toast('Menu d\'avant remis'); }
  },
  'remettre-menu': el => {
    if (!remettreMenu(el.dataset.id)) { fermer(); return toast('Ce menu a déjà été retiré.'); }
    sauver(); fermer(); onglet = 'menus'; rendre(); scrollTo(0, 0); toast('Menu remis');
  },
  'suppr-menu': el => {
    if (!confirm('Supprimer ce menu gardé ? On ne pourra plus le remettre.')) return;
    E.menusGardes = E.menusGardes.filter(g => g.id !== el.dataset.id);
    sauver(); rendre(); voirMenusGardes();
  },
  'choisir-ing': el => ouvrirChoixIng(el.parentElement.querySelector('select')),
  'fermer-ing': () => fenetreIng.close(),
  'prendre-ing': el => {
    const s = selectIng;
    fenetreIng.close();
    if (!s?.isConnected) return;
    s.value = el.dataset.id;
    s.dispatchEvent(new Event('input', { bubbles: true })); s.dispatchEvent(new Event('change', { bubbles: true }));
    s.parentElement.querySelector('button').focus();
  },
  terminer: el => proposerFin(el.dataset.id),
  fini: el => {
    const s = E.stock.find(x => x.id === el.dataset.id);
    if (!s) { fermer(); return toast('Ce produit a déjà été retiré.'); }
    E.stock = E.stock.filter(x => x !== s);
    const rachete = el.dataset.racheter && ajouterCourses(s.nom);
    sauver(); fermer(); rendre();
    toast(`${s.nom} : terminé${rachete ? ' · ajouté à la liste de courses 🛒' : ''}`);
  },
  plein: el => {
    const s = E.stock.find(x => x.id === el.dataset.id);
    if (s) { poserNiveau(s, null); sauver(); }
    fermer(); rendre();
  },
  'quotidien-stock': el => {
    const s = E.stock.find(x => x.id === el.dataset.id);
    if (!s) return;
    retenirQuotidien(cleQuotidien(s.ing, s.nom), s.ing ? ING[s.ing].nom : s.nom);
    E.stock = E.stock.filter(x => !(x.ing ? x.ing === s.ing : norm(x.nom) === norm(s.nom)) || x.pourMenus);
    sauver(); fermer(); rendre();
    toast(`${s.nom} n'est plus suivi : les prochains tickets le mettront de côté.`);
  },
  'oublier-quotidien': el => { oublierQuotidien(el.dataset.cle); sauver(); rendre(); },
  'suppr-stock': el => { E.stock = E.stock.filter(x => x.id !== el.dataset.id); sauver(); fermer(); rendre(); },
  'editer-personne': el => editerPersonne(el.dataset.id),
  'suppr-personne': el => { E.personnes = E.personnes.filter(x => x.id !== el.dataset.id); sauver(); fermer(); rendre(); },
  melanger: () => { alea = 6; rendre(); },
  'source-idees': el => { choixIdees.source = el.dataset.s; ideesIA = null; garderIdees(); rendre(); },
  'filtre-soir': el => {
    const f = el.dataset.f, l = choixIdees.filtres;
    choixIdees.filtres = l.includes(f) ? l.filter(x => x !== f) : [...l, f];
    ideesIA = null; garderIdees(); rendre();
  },
  'oublier-sans': el => { choixIdees.sans.splice(+el.dataset.i, 1); ideesIA = null; garderIdees(); rendre(); },
  'voir-idee': el => {
    const x = ideesCourantes[+el.dataset.i];
    ouvrir(htmlRecette(x, `<button class="btn principal" data-action="cuisiner-idee" data-i="${el.dataset.i}">Je le cuisine</button>`));
  },
  'cuisiner-idee': el => {
    deduire(ideesCourantes[+el.dataset.i].lignes); sauver(); fermer(); rendre();
    toast('Bon appétit ! Le stock a été mis à jour.');
  },
  ia: () => demanderIA(),
  'inventaire-dabord': () => {
    fichiersEnAttente = null; fermer(); onglet = 'stock'; rendre(); scrollTo(0, 0);
    toast('Ajoute ce que tu as déjà, puis repartage ton ticket');
  },
  'importer-quand-meme': () => {
    if (document.getElementById('inventaire-fait')?.checked) { E.reglages.inventaireFait = true; sauver(); }
    const f = fichiersEnAttente; fichiersEnAttente = null;
    if (f) importerTicket(f, true);
  },
  'voir-ia': el => ouvrir(htmlRecette(recetteIA(+el.dataset.i), `<button class="btn principal" data-action="cuisiner-ia" data-i="${el.dataset.i}">Je le cuisine</button>`)),
  'cuisiner-ia': el => {
    const r = ideesIA[+el.dataset.i];
    deduire((r.ingredients || []).filter(x => ING[x.id]).map(x => ({ i: x.id, q: qDefaut(x.id) * nbCouverts() })));
    ideesIA.splice(+el.dataset.i, 1); sauver(); fermer(); rendre();
    toast('Bon appétit ! Vérifie les quantités restantes dans le stock.');
  },
  'creer-foyer': async el => {
    el.disabled = true; el.textContent = 'Création…';
    try { await sync.creer(); rendre(); toast('Foyer créé ! Invite maintenant ta famille.'); }
    catch (e) { el.disabled = false; el.textContent = 'Créer le foyer partagé'; toast('Création impossible : ' + (e.message || 'réseau ?')); }
  },
  rejoindre: async el => {
    el.disabled = true; el.textContent = 'Connexion…';
    try {
      await sync.rejoindre(el.dataset.code, () => {
        garderMenu();
        E.stock = []; E.personnes = []; E.extras = []; E.menu = null; E.coches = {};
        sauverLocal();
      });
      fermer(); onglet = 'foyer'; rendre(); toast('Bienvenue dans le foyer !');
    } catch (e) {
      el.disabled = false; el.textContent = 'Rejoindre';
      toast(e.message || 'Impossible de rejoindre le foyer.');
    }
  },
  inviter: async () => {
    const f = sync.foyer(), lien = lienInvitation(f.code);
    const texte = `Rejoins notre foyer sur Au fourneau pour partager le stock et la liste de courses 🛒\n\n`
      + `1. Ouvre ce lien dans Chrome (ou Safari sur iPhone), pas dans WhatsApp : ${lien}\n`
      + `2. Appuie sur « Rejoindre »\n`
      + `3. Installe l'appli : menu du navigateur → « Ajouter à l'écran d'accueil »\n\n`
      + `Sur iPhone, une fois l'appli installée, ouvre-la et entre ce code dans Foyer → Rejoindre : ${formaterCode(f.code)}`;
    try {
      if (navigator.share) await navigator.share({ title: 'Au fourneau', text: texte });
      else { await navigator.clipboard.writeText(texte); toast('Invitation copiée'); }
    } catch { /* partage annulé */ }
  },
  'quitter-foyer': async () => {
    if (!confirm('Quitter le foyer partagé ? Ce téléphone garde une copie des données, mais ne recevra plus les mises à jour.')) return;
    await sync.quitter(); rendre(); toast('Tu as quitté le foyer');
  },
  exporter: () => {
    const { cleApi, ...reglages } = E.reglages;
    const blob = new Blob([JSON.stringify({ ...E, reglages }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `menus-sauvegarde-${aujourdhui()}.json`; a.click();
  },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-action]');
  if (!el || el.type === 'checkbox' || el.type === 'file') return;
  const f = actions[el.dataset.action];
  if (f) { e.preventDefault(); f(el); }
});
document.addEventListener('change', async e => {
  const el = e.target;
  if (el.form?.dataset.form === 'composer') {
    document.getElementById('nb-composer').textContent = texteComposer(choixComposer(el.form));
    return;
  }
  if (el.matches('input[type=checkbox][data-action]')) return actions[el.dataset.action](el);
  if (el.dataset.action === 'importer' && el.files[0]) {
    try {
      const d = JSON.parse(await el.files[0].text());
      if (!Array.isArray(d.stock) || !Array.isArray(d.personnes)) throw new Error();
      E = { ...defaut(), ...d, reglages: { ...defaut().reglages, ...d.reglages, cleApi: E.reglages.cleApi } };
      sauver(); rendre(); toast('Sauvegarde importée');
    } catch { toast('Fichier de sauvegarde invalide'); }
  }
  if (el.dataset.action === 'ticket' && el.files.length) {
    const fichiers = [...el.files]; el.value = '';
    importerTicket(fichiers);
  }
  if (el.dataset.action === 'photo-recette' && el.files.length) {
    const fichiers = [...el.files]; el.value = '';
    importerRecette(fichiers);
  }
  if (el.dataset.ingr) document.getElementById('u-' + el.dataset.ingr).textContent = ING[el.value]?.unite || '';
  if (el.dataset.action === 'photos' && el.files.length) {
    const fichiers = [...el.files]; el.value = '';
    importerTicket(fichiers, true, 'photos');
  }
  if (el.name === 'lieu' && el.form) changerLieu(el);
  if (el.dataset.lieu) {
    const l = lieuDe(el.dataset.lieu);
    const v = el.value.trim();
    if (l && v) { l[el.dataset.champ] = v; sauver(); }
  }
  if (el.dataset.action === 'photo-code' && el.files[0]) {
    const etat = document.getElementById('scan-etat');
    if (etat) etat.textContent = 'Lecture de la photo…';
    const code = await lireImage(el.files[0]).catch(() => null);
    if (code) traiterCode(code); else if (etat) etat.textContent = 'Code non lu. Réessaie de plus près, ou tape-le.';
  }
  if (el.closest('form[data-form=reglages]')) {
    const f = new FormData(el.form);
    E.reglages.jours = +f.get('jours'); E.reglages.tempsMax = +f.get('tempsMax');
    E.reglages.couverts = +f.get('couverts') || 0;
    E.reglages.repas = ['midi', 'soir'].filter(m => f.get(m));
    if (!E.reglages.repas.length) E.reglages.repas = ['soir'];
    sauver(); toast('Réglages enregistrés');
  }
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.matches('[data-auto-ing]')) {
    const sel = el.form.elements.ing, id = detecter(el.value);
    if (id && !sel.dataset.touche) { sel.value = id; el.form.elements.u.value = ING[id].unite; }
  }
  if (el.matches('select[name=ing]')) el.dataset.touche = '1';
  if (el.dataset.autoIngr) {
    const sel = el.form.elements['i-' + el.dataset.autoIngr], id = detecter(el.value);
    if (id && !sel.dataset.touche) { sel.value = id; document.getElementById('u-' + el.dataset.autoIngr).textContent = ING[id].unite; }
  }
  if (el.dataset.ingr) el.dataset.touche = '1';
  if (el.id === 'cherche-ing') return filtrerIng(el.value);
  if (el.id === 'recherche-stock') { rechercheStock = el.value; filtrerStock(); }
  if (el.matches('[data-filtre]')) {
    const q = norm(el.value);
    contenu.querySelectorAll('[data-nom]').forEach(b => { b.hidden = q && !b.dataset.nom.includes(q); });
  }
});
document.addEventListener('submit', e => {
  const form = e.target, type = form.dataset.form;
  if (!type) return;
  e.preventDefault();
  const f = new FormData(form);
  if (type === 'ranger-viandes') {
    let n = 0;
    for (const s of E.stock) {
      const l = f.get(`l-${s.id}`);
      if (!l) continue;
      if (estCongel(l)) s.peremption = plusMois('', MOIS_CONGEL);
      s.lieu = l; n++;
    }
    if (n) sauver();
    fermer(); rendre();
    if (n) toast(`${n} produit${n > 1 ? 's' : ''} rangé${n > 1 ? 's' : ''}`);
  } else if (type === 'nos-jours') {
    const auj = aujourdhui(), debut = E.menu?.jours[0]?.date || auj, hors = {};
    for (const [d, h] of Object.entries(E.reglages.hors || {})) if ((d >= debut && d < auj) || d > form.dataset.fin) hors[d] = h;
    for (let d = auj; d <= form.dataset.fin; d = jourPlus(d, 1)) {
      const m = MOMENTS.filter(x => E.reglages.repas.includes(x) ? !f.get(`${x}-${d}`) : estHors(d, x));
      if (m.length) hors[d] = { m, note: (f.get(`note-${d}`) || '').trim() };
    }
    E.reglages.hors = hors;
    replacerPlats(); sauver(); fermer(); rendre();
    toast(E.menu ? 'Jours enregistrés, les plats ont été replacés' : 'Jours enregistrés, les menus en tiendront compte');
  } else if (type === 'garder-menu') {
    const nom = f.get('nom').trim() || 'Menu du ' + new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
    if (garderMenu(nom)) { sauver(); rendre(); voirMenusGardes(); toast(`« ${nom} » gardé`); }
  } else if (type === 'composer') {
    genererMenu(choixComposer(form));
  } else if (type === 'sans-soir') {
    const mot = f.get('mot').trim().replace(/^sans\s+/i, '');
    if (mot && !choixIdees.sans.some(m => norm(m) === norm(mot))) { choixIdees.sans.push(mot); ideesIA = null; garderIdees(); }
    rendre();
  } else if (type === 'extra') {
    const nom = f.get('nom').trim();
    if (nom) { E.extras.push({ id: uid(), nom, fait: false }); sauver(); rendre(); }
  } else if (type === 'rapide') {
    const items = analyserSaisie(f.get('texte'));
    E.stock.push(...items); sauver(); rendre(); demanderViandes(items);
    const inconnus = items.filter(i => !i.ing).length;
    toast(`${items.length} ajouté${items.length > 1 ? 's' : ''}${inconnus ? ` (${inconnus} non reconnu${inconnus > 1 ? 's' : ''} : touche pour préciser)` : ''}`);
  } else if (type === 'stock') {
    const data = { nom: f.get('nom').trim(), ing: f.get('ing') || null, q: f.get('q') === '' ? null : +f.get('q'), u: f.get('u'), peremption: f.get('peremption'), lieu: f.get('lieu') || (form.dataset.id ? undefined : lieuParDefaut(f.get('ing'), f.get('nom'))), code: f.get('code') || undefined };
    const id = form.dataset.id;
    const existant = id && E.stock.find(x => x.id === id);   // peut avoir été supprimé entre-temps sur un autre téléphone
    if (f.get('lieu') && f.get('lieu') !== existant?.lieu) retenirPlace({ ...data, niveau: existant?.niveau });
    if (existant && data.q !== (existant.q ?? null)) { data.niveau = undefined; data.qInit = undefined; }   // quantité saisie : elle remplace le niveau
    if (existant) Object.assign(existant, data); else E.stock.push({ id: id || uid(), ...data });
    sauver(); fermer(); rendre();
    if (!existant) demanderViandes(E.stock.slice(-1));
  } else if (type === 'personne') {
    const coupe = s => s.split(',').map(x => x.trim()).filter(Boolean);
    const data = { nom: f.get('nom').trim(), regime: f.get('regime'), allergies: f.getAll('allergie'), aime: coupe(f.get('aime')), naimePas: coupe(f.get('naimePas')) };
    const id = form.dataset.id;
    const existante = id && E.personnes.find(x => x.id === id);
    if (existante) Object.assign(existante, data); else E.personnes.push({ id: id || uid(), ...data });
    sauver(); fermer(); rendre();
  } else if (type === 'ticket') {
    const garder = f.getAll('garder');
    // Ce qui manque pour les menus : pour un produit du quotidien, on garde seulement cette part.
    const manques = Object.fromEntries(listeCourses().achats.filter(a => a.q).map(a => [a.id, a.q]));
    let nStock = 0, nQuot = 0, nMenus = 0;
    const ajoutes = [];
    for (const i of garder) {
      const q = f.get(`q-${i}`), nom = f.get(`nom-${i}`).trim() || 'Produit', ing = f.get(`ing-${i}`) || null;
      const item = { id: uid(), nom, ing, q: q === '' ? null : +q, u: f.get(`u-${i}`), peremption: f.get(`e-${i}`) || '', lieu: f.get('lieu') || lieuParDefaut(ing, nom) };
      const cle = cleQuotidien(ing, nom);
      if (f.get(`quot-${i}`)) {
        retenirQuotidien(cle, ing ? ING[ing].nom : nom); nQuot++;
        if (ing && manques[ing] > 0) {
          const achete = item.q == null ? null : versUnite(item, ING[ing]);
          const garde = achete == null ? manques[ing] : Math.min(manques[ing], achete);
          manques[ing] -= garde;
          if (garde > 0) { E.stock.push({ ...item, q: garde, u: ING[ing].unite, pourMenus: true }); nMenus++; }
        }
        continue;
      }
      if (form.dataset.quot) oublierQuotidien(cle);
      E.stock.push(item); ajoutes.push(item); nStock++;
    }
    ticketLu = null; sauver(); fermer(); onglet = 'stock'; rendre();
    toast([`${nStock} produit${nStock > 1 ? 's' : ''} ajouté${nStock > 1 ? 's' : ''} au stock`,
      nQuot ? `${nQuot} du quotidien non suivi${nQuot > 1 ? 's' : ''}` : '',
      nMenus ? `${nMenus} gardé${nMenus > 1 ? 's' : ''} pour les menus` : ''].filter(Boolean).join(' · '));
    demanderViandes(ajoutes);
  } else if (type === 'recette') {
    const portions = Math.max(1, +f.get('portions') || 1);
    const ing = [], autres = [];
    form.querySelectorAll('fieldset.ingr').forEach(fs => {
      const k = fs.dataset.k, nom = f.get(`n-${k}`).trim(), i = f.get(`i-${k}`), q = f.get(`q-${k}`), texte = f.get(`t-${k}`).trim();
      if (!nom && !i) return;
      if (i) ing.push({ i, q: q === '' ? null : Math.round(+q / portions * 100) / 100, nom: nom || ING[i].nom, texte });
      else autres.push({ nom, texte });
    });
    const placard = f.get('placard').split(',').map(x => x.trim()).filter(Boolean).map(x => detecter(x) || x);
    const data = { perso: true, nom: f.get('nom').trim(), temps: Math.max(1, +f.get('temps') || 30), portions, ing, autres, placard,
      leger: !!f.get('leger'),
      etapes: f.get('etapes').split('\n').map(x => x.replace(/^\s*\d+[.)]\s*/, '').trim()).filter(Boolean) };
    const existante = form.dataset.id && E.recettes.find(x => x.id === form.dataset.id);
    if (existante) Object.assign(existante, data); else E.recettes.push({ id: 'perso-' + uid(), ...data });
    sauver(); fermer(); onglet = 'recettes'; rendre();
    toast(existante ? 'Recette enregistrée' : `« ${data.nom} » est gardée dans tes recettes`);
  } else if (type === 'ranger-lot') {
    const cible = f.get('cible'), ids = new Set(f.getAll('id'));
    if (!cible || !ids.size) return toast(ids.size ? 'Choisis un endroit' : 'Coche au moins un produit');
    let n = 0;
    for (const s of E.stock) {
      if (!ids.has(s.id)) continue;
      if (estCongel(cible) && !estCongel(s.lieu)) s.peremption = plusMois('', MOIS_CONGEL);
      s.lieu = cible; retenirPlace(s); n++;
    }
    sauver(); fermer(); rendre();
    toast(`${n} produit${n > 1 ? 's' : ''} rangé${n > 1 ? 's' : ''} : ${nomLieu(cible)}`);
  } else if (type === 'lieu') {
    const nom = f.get('nom').trim();
    if (nom) { E.lieux.push({ id: uid(), nom, type: f.get('type') }); sauver(); rendre(); toast(`« ${nom} » ajouté`); }
  } else if (type === 'retrait') {
    const s = E.stock.find(x => x.id === form.dataset.id);
    if (!s) { fermer(); return toast('Ce produit a déjà été retiré.'); }
    const pris = f.has('q') && f.get('q') !== '' ? +f.get('q') : Infinity;
    const reste = s.q == null || s.q === '' ? 0 : Math.round((+s.q - pris) * 100) / 100;
    // On retient le code pour reconnaître directement ce produit la prochaine fois.
    if (reste > 0) { s.q = reste; if (form.dataset.code && !s.code) s.code = form.dataset.code; }
    else E.stock = E.stock.filter(x => x !== s);
    const rachete = f.get('racheter') && ajouterCourses(s.nom);
    sauver(); rendre();
    ouvrir(`<h2>✓ ${esc(s.nom)}</h2><p>${reste > 0 ? `Il en reste ${fmtQ(reste, s.u)}.` : 'Retiré du stock.'}${rachete ? ' Ajouté à la liste de courses 🛒' : ''}</p>${finRetrait}`);
  } else if (type === 'rejoindre') {
    const code = f.get('code').trim();
    if (code) confirmerRejoindre(code);
  } else if (type === 'cle') {
    E.reglages.cleApi = f.get('cle').trim(); sauver(); toast(E.reglages.cleApi ? 'Clé enregistrée sur cet appareil' : 'Clé retirée');
  } else if (type === 'code') {
    const code = f.get('code').replace(/\D/g, '');
    if (code) { if (arretScanner) { arretScanner(); arretScanner = null; } traiterCode(code); }
  }
});
document.querySelector('.onglets').addEventListener('click', e => {
  const b = e.target.closest('button[data-onglet]');
  if (b) { onglet = b.dataset.onglet; alea = 0; rendre(); scrollTo(0, 0); }
});

let minuteurToast;
function toast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg; t.classList.add('visible');
  clearTimeout(minuteurToast); minuteurToast = setTimeout(() => t.classList.remove('visible'), 3200);
}

if ('serviceWorker' in navigator && location.protocol !== 'file:') navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(() => {});
rendre();
if (!sync?.foyer()) classerNouveaux();   // en foyer partagé : après réception, pour ne rien écraser (voir surEtat)
partageRecu();
if (sync) {
  const invitation = new URLSearchParams(location.search).get('foyer');
  if (invitation) {
    history.replaceState(null, '', location.pathname);
    if (sync.foyer()?.code === invitation.toUpperCase()) toast('Tu fais déjà partie de ce foyer');
    else { onglet = 'foyer'; rendre(); confirmerRejoindre(invitation); }
  }
  sync.demarrer();
}
