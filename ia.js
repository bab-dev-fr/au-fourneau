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

const TICKET = `Tu lis des tickets de caisse de supermarché français (souvent E.Leclerc), avec leurs abréviations
(ex. « CHIPO VOL X6 » = chipolatas de volaille x6, « EMMENT RAPE 200G » = emmental râpé 200 g).
Tu réponds uniquement avec un objet JSON valide, sans texte autour.`;

/** Lit un ou plusieurs fichiers (photos, captures ou PDF) d'un même ticket. */
export async function lireTicket({ cle, fichiers, ingredients }) {
  const client = await creerClient(cle);
  const blocs = [];
  for (const f of fichiers) {
    const data = await enBase64(f);
    if (f.type === 'application/pdf') blocs.push({ type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } });
    else blocs.push({ type: 'image', source: { type: 'base64', media_type: f.type || 'image/jpeg', data } });
  }
  blocs.push({ type: 'text', text: `Voici un ticket de caisse${fichiers.length > 1 ? ' en plusieurs captures (attention aux lignes en double entre deux captures)' : ''}.
Liste chaque produit acheté. Ignore les totaux, remises, points fidélité, sacs et consignes.

Pour chaque produit :
- "libelle" : le texte exact du ticket
- "nom" : un nom clair en français (ex. « Chipolatas de volaille »)
- "ingredient" : l'identifiant le plus proche dans cette liste, ou null si aucun ne convient :
${ingredients.map(i => `${i.id} (${i.nom})`).join(', ')}
- "quantite" : quantité totale achetée (nombre), en tenant compte des multiplicateurs et du poids indiqué ; null si inconnue
- "unite" : "g", "ml" ou "pièce"
- "alimentaire" : false pour l'hygiène, l'entretien, etc.

Format : {"magasin":"...","date":"AAAA-MM-JJ ou null","produits":[{"libelle":"...","nom":"...","ingredient":"...","quantite":500,"unite":"g","alimentaire":true}]}` });
  const data = await demander(client, TICKET, blocs);
  if (!Array.isArray(data.produits)) throw new Error('Aucun produit trouvé sur ce ticket.');
  return data;
}

export async function recettesIA({ cle, reste, interdits, gouts, couverts, tempsMax }) {
  const client = await creerClient(cle);

  const consigne = `Propose 3 recettes pour ${couverts} personne(s), prêtes en ${tempsMax} minutes maximum (le plus rapide possible).
Utilise en priorité les ingrédients qui périment bientôt (champ "jours" petit), et principalement ceux de cette liste.
Tu peux ajouter seulement des produits de placard : sel, poivre, huile, vinaigre, moutarde, sucre, farine, épices.

Ingrédients disponibles (hors repas déjà prévus) :
${JSON.stringify(reste)}

Ingrédients interdits pour ce foyer : ${interdits.length ? interdits.join(', ') : 'aucun'}
Personnes : ${JSON.stringify(gouts)}

Format de réponse :
{"recettes":[{"nom":"...","temps":15,"pourquoi":"une phrase courte",
"ingredients":[{"id":"id de la liste ou null","nom":"...","quantite":"200 g"}],
"etapes":["...","..."]}]}`;

  const data = await demander(client, SYSTEME, consigne);
  if (!Array.isArray(data.recettes) || !data.recettes.length) throw new Error('L\'IA n\'a proposé aucune recette.');
  return data.recettes;
}
