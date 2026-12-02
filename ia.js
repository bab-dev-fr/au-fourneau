// Recettes improvisées par Claude (optionnel, nécessite une clé API Anthropic).
const SDK = 'https://cdn.jsdelivr.net/npm/@anthropic-ai/sdk@1.8.0/+esm';

const SYSTEME = `Tu es un cuisinier familial français. Tu proposes des recettes SIMPLES et RAPIDES :
peu d'étapes, ustensiles courants, aucune technique compliquée.
Tu respectes strictement les régimes, allergies et ingrédients interdits indiqués.
Tu réponds uniquement avec un objet JSON valide, sans texte autour.`;

export async function recettesIA({ cle, reste, interdits, gouts, couverts, tempsMax }) {
  const { default: Anthropic } = await import(SDK);
  // La clé est fournie par l'utilisatrice et reste sur son appareil.
  const client = new Anthropic({ apiKey: cle, dangerouslyAllowBrowser: true });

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

  const reponse = await client.beta.messages.create({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low' },
    system: SYSTEME,
    messages: [{ role: 'user', content: consigne }],
  });

  if (reponse.stop_reason === 'refusal') throw new Error('L\'IA a refusé cette demande. Réessaie.');
  const texte = reponse.content.filter(b => b.type === 'text').map(b => b.text).join('');
  const debut = texte.indexOf('{'), fin = texte.lastIndexOf('}');
  let data;
  try { data = JSON.parse(texte.slice(debut, fin + 1)); } catch { throw new Error('Réponse de l\'IA illisible, réessaie.'); }
  if (!Array.isArray(data.recettes) || !data.recettes.length) throw new Error('L\'IA n\'a proposé aucune recette.');
  return data.recettes;
}
