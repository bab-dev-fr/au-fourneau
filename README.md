# Menus du foyer

Web app (PWA) pour composer les menus de la semaine selon les goûts de chacun,
générer la liste de courses, gérer les réserves en scannant les codes-barres
et improviser des recettes simples et rapides avec ce qui reste.

## Lancer en local

```powershell
python -m http.server 5173 --directory menus
```

Puis ouvrir http://localhost:5173.

## Sur le téléphone

La caméra ne fonctionne qu'en **https** (ou sur localhost). Pour l'utiliser sur un
téléphone, il faut héberger le dossier `menus/` sur un hébergement statique gratuit
(GitHub Pages, Netlify, Cloudflare Pages…), puis « Ajouter à l'écran d'accueil ».
En attendant, le bouton « Photo du code » marche aussi sans https.

## Fonctionnement

- **Foyer** : personnes, régime, allergies (strictement respectés, ingrédients du placard compris), goûts (orientent les choix).
  Les 14 allergènes majeurs sont proposés. Quand quelqu'un a une allergie, la recette signale les produits transformés
  (pain, jambon, bouillon, sauces…) à vérifier sur l'étiquette, leur composition changeant selon la marque.
- **Menus** : recettes de 30 min max par défaut, sans répétition, en favorisant ce qui est en stock
  et ce qui périme bientôt. 🔀 pour changer un plat, « C'est cuisiné » déduit du stock.
  Les menus finissent ce qui est entamé : un produit frais ouvert par un repas (crème, lardons, fromage…)
  ou déjà entamé dans les réserves revient dans un plat des 3 jours suivants (♻️ finit la crème).
  À la composition, on choisit de tenir compte ou non des placards, et un ou plusieurs styles : simple et équilibré
  (protéine, légumes et féculent, environ 30 à 45 min, même au-delà du temps max du foyer), léger, végétarien,
  rapide (20 min max). Ils se cumulent. Les mêmes styles filtrent « Choisir un plat » (🔀), pour ce plat seulement.
  « 🗂️ Menus gardés » : l'ancien menu est mis de côté à chaque recomposition (5 derniers), ou gardé sous un nom ; on le remet d'un geste.
  « Nos jours à la maison » : on décoche les repas pris ailleurs ou à part (avec une note, ex. « réveillon chez Mamie ») ;
  les plats prévus glissent, dans l'ordre, sur les jours de présence. Partagé avec le foyer, gardé quand on recompose.
- **Courses** : ingrédients des menus moins le stock, par rayon. Les articles cochés
  peuvent être rangés dans le stock d'un geste. La liste se partage (📤) ou s'enregistre en fichier texte, par rayon (📄).
- **Stock** : scan (Open Food Facts), ajout rapide (« 6 œufs, 500 g pâtes »), dates de péremption,
  tri par date, par type de produit ou par endroit (frigo, congélateur, placard), groupes repliables.
  « Retirer en scannant » : scanner un produit qu'on sort pour le retirer (tout ou en partie).
  Barre de recherche : on tape le nom d'un produit utilisé et on le retire en un geste.
  Sans peser : la pastille au bout de chaque ligne change le niveau à chaque toucher (⚪ plein, 🟢 entamé,
  🟡 à moitié, 🔴 presque fini) ; « presque fini » l'ajoute à la liste de courses.
  Toucher encore 🔴 (ou « ✅ Terminé » dans la fiche) sort le produit des réserves, avec ou sans rachat.
- **Produits du quotidien** : jambon, yaourts, goûters… ne sont pas suivis dans les réserves (rien à noter quand on en mange).
  On les marque sur une ligne de ticket ou depuis le stock, l'appli s'en souvient (liste dans Foyer). Si un menu en a besoin,
  ils passent dans les courses et, à l'import du ticket, seule la quantité utile à la recette est gardée en stock.
- **Endroits de rangement** (Foyer) : chaque foyer crée les siens (cellier, congélateur de la grange…),
  avec un type (au frais, congélateur, ambiant) qui règle les dates. Partagés avec la famille.
  L'épicerie va au placard par défaut ; dès qu'on range un produit ailleurs (hors congélateur), l'appli retient cet endroit pour les suivants.
  Conserves, confitures, miel et sauces vont au cellier s'il existe ; une fois entamés, les sauces passent au frigo et le miel au placard.
  Pour la viande, l'appli demande : frigo ou congélateur.
  Le groupe « Animaux » (croquettes, os à moelle…) n'entre jamais dans les idées ni les menus.
- **Tickets de caisse** : partager un ticket (PDF ou capture d'écran, par ex. depuis Mon E.Leclerc)
  vers l'appli installée sur Android, ou bouton « Importer un ticket ». L'IA lit le ticket,
  on vérifie la liste, et les produits entrent dans le stock (clé API nécessaire).
- **Photo de produits** : photographier des étiquettes (viandes congelées, boucherie, placards).
  L'IA lit nom, poids et date imprimée. Rangé au congélateur, la date devient une estimation
  (date lue + 6 mois, modifiable) et le produit est marqué ❄️.
- **Recettes** : prendre une recette en photo (livre, fiche, carnet, capture) ; l'IA la recopie,
  on vérifie, et elle est gardée pour le foyer (partagée). Nos recettes entrent dans les menus,
  les idées et la liste de courses. Saisie à la main possible.
- **Idées** : recettes et modèles d'improvisation (omelette, poêlée, salade, velouté, wraps, tartines).
  Trois sources : « Mes réserves » (ce qui n'est pas réservé aux menus), « Mes courses » (réserves + liste de courses)
  ou « Sans le stock » (recettes rapides selon les goûts, avec ce qu'il faut acheter).
  Filtres « ce soir » (sans viande, sans poisson, sans porc, sans laitage, ou « sans… » au choix) : valables
  le jour même, sur ce téléphone, sans changer les goûts du foyer. Option IA (Claude) avec une clé API Anthropic.

- **Partage familial** (Foyer) : un foyer partagé via Supabase, rejoint par code ou lien d'invitation.
  Stock, personnes, menus et liste sont synchronisés en temps réel, élément par élément ; hors ligne,
  les modifications partent au retour du réseau. La clé API IA reste propre à chaque téléphone.

Sans foyer partagé, les données restent dans le navigateur (export/import JSON dans Foyer).

## Supabase

- `supabase.sql` : tables, règles de sécurité (RLS) et fonctions, à exécuter une fois dans le SQL Editor.
- Activer « Allow anonymous sign-ins » dans Authentication.
- `config.js` : URL du projet et clé *publishable* (publiques par conception). Jamais la clé secrète.

## Fichiers

- `recettes.js` : ingrédients, recettes, modèles d'improvisation (facile à enrichir)
- `app.js` : logique et écrans
- `scan.js` : lecture des codes-barres + Open Food Facts
- `ia.js` : recettes improvisées par Claude (optionnel)
