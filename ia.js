// Recettes improvisées par Claude (optionnel, nécessite une clé API Anthropic).
const SDK = 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.8.0/+esm';

const SYSTEME = `Tu es un cuisinier familial français. Tu proposes des recettes SIMPLES et RAPIDES :
peu d'étapes, ustensiles courants, aucune technique compliquée.
Tu respectes strictement les régimes, allergies et ingrédients interdits indiqués.
Tu réponds uniquement avec un objet JSON valide, sans texte autour.`;

async function creerClient(cle) {
  const { default: Anthropic } = await import(SDK);
  // La clé est fournie par l'utilisatrice et reste sur son appareil.
  return new Anthropic({ apiKey: cle, dangerouslyAllowBrowser: true });
}

async function demander(client, system, contenu) {
  const reponse = await client.beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low' },
    system,
    messages: [{ role: 'user', content: contenu }],
  });
  if (reponse.stop_reason === 'refusal') throw new Error('L\'IA a refusé cette demande. Réessaie.');
  const texte = reponse.content.filter(b => b.type === 'text').map(b => b.text).join('');
  try { return JSON.parse(texte.slice(texte.indexOf('{'), texte.lastIndexOf('}') + 1)); }
  catch { throw new Error('Réponse de l\'IA illisible, réessaie.'); }
}

function enBase64(fichier) {
  return new Promise((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(',')[1]);
    r.onerror = ko;
    r.readAsDataURL(fichier);
  });
}

// L'API réduit de toute façon les images au-delà de 1568 px : on le fait avant l'envoi (moins lourd).
async function alleger(fichier) {
  try {
    const img = await createImageBitmap(fichier);
    const echelle = Math.min(1, 1568 / Math.max(img.width, img.height));
    const toile = document.createElement('canvas');
    toile.width = Math.round(img.width * echelle); toile.height = Math.round(img.height * echelle);
    toile.getContext('2d').drawImage(img, 0, 0, toile.width, toile.height);
    const blob = await new Promise(ok => toile.toBlob(ok, 'image/jpeg', 0.88));
    return blob && blob.size < fichier.size ? new File([blob], 'ticket.jpg', { type: 'image/jpeg' }) : fichier;
  } catch { return fichier; }
}

const LECTURE = `Tu lis des tickets de caisse de supermarché français (souvent E.Leclerc), avec leurs abréviations
(ex. « CHIPO VOL X6 » = chipolatas de volaille x6, « EMMENT RAPE 200G » = emmental râpé 200 g),
ainsi que des étiquettes de produits photographiés (poids net, dates, nom du produit).
Tu réponds uniquement au format demandé : une ligne JSON par élément, sans aucun autre texte.`;

async function preparerBlocs(fichiers) {
  const blocs = [];
  for (const f of fichiers) {
    if (f.type === 'application/pdf') {
      blocs.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: await enBase64(f) } });
    } else {
      const img = await alleger(f);
      blocs.push({ type: 'image', source: { type: 'base64', media_type: img.type || 'image/jpeg', data: await enBase64(img) } });
    }
  }
  return blocs;
}

const listeIngredients = ingredients => `- "i" : l'identifiant le plus proche dans cette liste, ou null :
${ingredients.map(i => `${i.id} (${i.nom})`).join(', ')}`;

/**
 * Lit un ou plusieurs fichiers (photos, captures ou PDF) d'un même ticket.
 * Les produits sont transmis un par un à surProduit pendant la lecture.
 */
export async function lireTicket({ cle, fichiers, ingredients, surProduit, surEntete }) {
  const consigne = `Voici un ticket de caisse${fichiers.length > 1 ? ' en plusieurs captures (attention aux lignes en double entre deux captures)' : ''}.
Liste chaque produit acheté, dans l'ordre du ticket. Ignore totaux, remises, points fidélité, sacs et consignes.

Réponds en JSON Lines, une ligne par élément, sans texte autour.
Première ligne : {"m":"magasin","d":"AAAA-MM-JJ ou null"}
Puis une ligne par produit : {"l":"libellé exact du ticket","n":"nom clair en français","i":"identifiant","q":500,"u":"g"}
${listeIngredients(ingredients)}
- "q" : quantité totale achetée (multiplicateurs et poids compris), null si inconnue
- "u" : "g", "ml" ou "pièce"
- ajoute "x":1 seulement pour un produit non alimentaire (hygiène, entretien…)`;
  const ticket = await lireEnFlux({ cle, fichiers, consigne, surProduit, surEntete });
  if (!ticket.produits.length) throw new Error('Aucun produit trouvé sur ce ticket.');
  return ticket;
}

/**
 * Lit des photos de produits à la maison (étiquettes, congélateur, placard…) :
 * nom, poids ou quantité, et date imprimée.
 */
export async function lirePhotos({ cle, fichiers, ingredients, surProduit }) {
  const consigne = `Voici ${fichiers.length > 1 ? `${fichiers.length} photos` : 'une photo'} de produits alimentaires à la maison (étiquettes, frigo, congélateur, placard).
Liste chaque produit distinct une seule fois, même s'il apparaît sur plusieurs photos. Plusieurs pièces identiques = une ligne avec la quantité totale.
Lis le poids net ou la quantité sur l'étiquette quand c'est lisible ; sinon estime-la et ajoute "c":1.

Réponds en JSON Lines, une ligne par produit, sans texte autour :
{"l":"texte principal de l'étiquette","n":"nom clair en français","i":"identifiant","q":500,"u":"g","e":"AAAA-MM-JJ"}
${listeIngredients(ingredients)}
- "q" : quantité (poids net, volume ou nombre de pièces), null si impossible à estimer
- "u" : "g", "ml" ou "pièce"
- "e" : date imprimée (à consommer jusqu'au, DLUO, date d'emballage ou de congélation), null si aucune n'est lisible
- ajoute "x":1 seulement pour un produit non alimentaire`;
  const lecture = await lireEnFlux({ cle, fichiers, consigne, surProduit });
  if (!lecture.produits.length) throw new Error('Aucun produit reconnu sur ces photos.');
  return lecture;
}

async function lireEnFlux({ cle, fichiers, consigne, surProduit, surEntete }) {
  const client = await creerClient(cle);
  const blocs = await preparerBlocs(fichiers);
  blocs.push({ type: 'text', text: consigne });

  const ticket = { magasin: null, date: null, produits: [] };
  let tampon = '';
  const traiterLigne = ligne => {
    ligne = ligne.trim().replace(/,$/, '');
    if (!ligne.startsWith('{')) return;
    let o;
    try { o = JSON.parse(ligne); } catch { return; }
    if ('m' in o || 'd' in o) { ticket.magasin = o.m || null; ticket.date = o.d || null; surEntete?.(ticket); return; }
    const p = { libelle: o.l || '', nom: o.n || o.l || 'Produit', ingredient: o.i || null, quantite: o.q ?? null, unite: o.u || null, alimentaire: !o.x,
      date: /^\d{4}-\d{2}-\d{2}$/.test(o.e || '') ? o.e : null, estime: !!o.c };
    ticket.produits.push(p);
    surProduit?.(p, ticket.produits.length - 1);
  };

  const flux = client.beta.messages.stream({
    model: 'claude-opus-5-5',
    max_tokens: 32000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low' },
    system: LECTURE,
    messages: [{ role: 'user', content: blocs }],
  });
  flux.on('text', morceau => {
    tampon += morceau;
    let n;
    while ((n = tampon.indexOf('\n')) >= 0) { traiterLigne(tampon.slice(0, n)); tampon = tampon.slice(n + 1); }
  });
  const fin = await flux.finalMessage();
  traiterLigne(tampon);
  if (fin.stop_reason === 'refusal') throw new Error('L\'IA a refusé de lire ces images. Réessaie.');
  return ticket;
}

export async function recettesIA({ cle, reste, interdits, gouts, couverts, tempsMax, libre = false, ceSoir = [] }) {
  const client = await creerClient(cle);

  const base = libre
    ? `Les réserves ne sont pas connues : propose des recettes avec des ingrédients courants de supermarché, peu nombreux.`
    : `Utilise en priorité les ingrédients qui périment bientôt (champ "jours" petit), et principalement ceux de cette liste.
Tu peux ajouter seulement des produits de placard : sel, poivre, huile, vinaigre, moutarde, sucre, farine, épices.

Ingrédients disponibles :
${JSON.stringify(reste)}`;
  const consigne = `Propose 3 recettes pour ${couverts} personne(s), prêtes en ${tempsMax} minutes maximum (le plus rapide possible).
${base}

Ingrédients interdits pour ce foyer : ${interdits.length ? interdits.join(', ') : 'aucun'}
${ceSoir.length ? `Pour ce repas, exclure aussi : ${ceSoir.join(', ')}.\n` : ''}Personnes : ${JSON.stringify(gouts)}

Format de réponse :
{"recettes":[{"nom":"...","temps":15,"pourquoi":"une phrase courte",
"ingredients":[{"id":"id de la liste ou null","nom":"...","quantite":"200 g"}],
"etapes":["...","..."]}]}`;

  const data = await demander(client, SYSTEME, consigne);
  if (!Array.isArray(data.recettes) || !data.recettes.length) throw new Error('L\'IA n\'a proposé aucune recette.');
  return data.recettes;
}

/**
 * Lit une recette photographiée (livre, fiche, écran) et la renvoie structurée.
 * Les quantités « q » sont données pour l'ensemble des portions, dans l'unité de l'ingrédient reconnu.
 */
export async function lireRecette({ cle, fichiers, ingredients }) {
  const client = await creerClient(cle);
  const blocs = await preparerBlocs(fichiers);
  blocs.push({ type: 'text', text: `Voici ${fichiers.length > 1 ? 'les pages d\'une recette' : 'une recette'} de cuisine. Recopie-la fidèlement, en français.

Format de réponse :
{"nom":"...","portions":4,"temps":30,
"ingredients":[{"nom":"tel qu'écrit, sans la quantité","texte":"quantité telle qu'écrite (ex. 2 c. à soupe)","i":"identifiant ou null","q":200}],
"placard":["sel","poivre"],
"etapes":["...","..."]}

- "portions" : nombre de personnes indiqué, sinon ton estimation
- "temps" : temps total en minutes (préparation + cuisson), estimé s'il n'est pas écrit
- "i" : l'identifiant le plus proche dans cette liste (unité entre crochets), ou null :
${ingredients.map(i => `${i.id} (${i.nom}) [${i.unite}]`).join(', ')}
- "q" : quantité totale pour toutes les portions, convertie dans l'unité entre crochets de cet identifiant ; null si impossible
- "placard" : sel, poivre, huile, épices et autres basiques qu'il suffit d'avoir sous la main
- "etapes" : les étapes de la recette, une par entrée, sans les numéros` });
  const data = await demander(client, LECTURE_RECETTE, blocs);
  if (!data.nom || !Array.isArray(data.etapes)) throw new Error('Je n\'ai pas trouvé de recette sur cette photo.');
  return data;
}

const LECTURE_RECETTE = `Tu recopies fidèlement des recettes de cuisine photographiées (livres, fiches, écrans, écriture manuscrite).
Tu n'inventes rien : si une information manque, tu fais l'estimation demandée.
Tu réponds uniquement avec un objet JSON valide, sans texte autour.`;
