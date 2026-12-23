// Base de données : ingrédients, recettes simples et rapides, modèles d'improvisation.
// Les quantités des recettes sont PAR PERSONNE, dans l'unité de l'ingrédient. q = 0 → « un peu ».

const RAYONS = {
  feculent: 'Épicerie', legume: 'Fruits & légumes', fruit: 'Fruits & légumes',
  viande: 'Boucherie & charcuterie', poisson: 'Poissonnerie', laitier: 'Crèmerie',
  fromage: 'Crèmerie', oeuf: 'Crèmerie', legumineuse: 'Épicerie', epicerie: 'Épicerie',
  basique: 'Placard', animaux: 'Animaux',
};

const ALLERGENES = {
  gluten: 'Gluten', lactose: 'Lactose', oeuf: 'Œuf', poisson: 'Poisson', crustaces: 'Crustacés',
  arachide: 'Arachide', fruits_a_coque: 'Fruits à coque', soja: 'Soja', sesame: 'Sésame',
  celeri: 'Céleri', moutarde: 'Moutarde', sulfites: 'Sulfites', lupin: 'Lupin', mollusques: 'Mollusques',
};
// Produits transformés : leur composition change selon la marque, l'étiquette fait foi.
const TRANSFORMES = ['pain', 'tortillas', 'gnocchis', 'nouilles', 'pate_feuilletee', 'lardons', 'jambon', 'chorizo', 'saucisses',
  'tomates_concassees', 'lait_coco', 'pesto', 'sauce_soja', 'curry', 'olives', 'bouillon', 'vinaigre', 'moutarde', 'epices', 'chips', 'aperitif', 'cereales',
  'charcuterie', 'desserts', 'glaces', 'biscuits', 'chocolat', 'soupes', 'compotes', 'boissons', 'alcools',
  'sauces', 'raviolis', 'poisson_conserve', 'poisson_fume', 'pate_pizza', 'puree_celeri'];
// Ajoutés en version 26 : les produits déjà en stock sont reclassés une fois.
const NOUVEAUX = ['confiture', 'miel', 'sauces', 'raviolis', 'fruits_sirop', 'poisson_conserve', 'poisson_fume', 'boeuf', 'abats', 'porc', 'viandes',
  'fromage', 'pate_pizza', 'puree_celeri', 'cafe', 'chips', 'aperitif', 'cereales'];
const NOUVEAUX_31 = ['animaux', 'animaux_congel', 'clementines', 'oranges', 'poires', 'raisin', 'fraises', 'peches', 'exotiques', 'fruits', 'choux', 'courges', 'racines', 'legumes', 'haricots_blancs', 'charcuterie', 'poissons', 'coquillages', 'desserts', 'glaces', 'biscuits', 'chocolat', 'the', 'compotes', 'fruits_secs', 'soupes', 'boissons', 'alcools', 'celeri'];

const REGIMES = {
  tout: 'Mange de tout', sans_porc: 'Sans porc', pescetarien: 'Pescétarien',
  vegetarien: 'Végétarien', vegan: 'Végan',
};

// [id, nom, catégorie, unité, mots-clés de détection, allergènes, options]
const INGREDIENTS = [
  ['pates', 'Pâtes', 'feculent', 'g', ['spaghetti', 'penne', 'fusilli', 'tagliatelle', 'coquillette', 'macaroni', 'linguine', 'farfalle', 'pate', 'torsade'], ['gluten']],
  ['riz', 'Riz', 'feculent', 'g', ['riz', 'basmati']],
  ['semoule', 'Semoule', 'feculent', 'g', ['semoule', 'couscous', 'boulgour'], ['gluten']],
  ['quinoa', 'Quinoa', 'feculent', 'g', ['quinoa']],
  ['pommes_de_terre', 'Pommes de terre', 'feculent', 'g', ['pomme de terre', 'patate', 'grenaille'], [], { rayon: 'Fruits & légumes' }],
  ['pain', 'Pain', 'feculent', 'tranche', ['pain', 'baguette', 'pain de mie', 'campagne'], ['gluten'], { rayon: 'Boulangerie' }],
  ['tortillas', 'Tortillas', 'feculent', 'pièce', ['tortilla', 'wrap', 'galette de ble'], ['gluten']],
  ['gnocchis', 'Gnocchis', 'feculent', 'g', ['gnocchi'], ['gluten'], { rayon: 'Crèmerie' }],
  ['nouilles', 'Nouilles', 'feculent', 'g', ['nouille', 'ramen', 'udon', 'soba', 'vermicelle'], ['gluten']],
  ['pate_feuilletee', 'Pâte à tarte (feuilletée, brisée, sablée)', 'feculent', 'pièce', ['pate feuilletee', 'pate brisee', 'pate sablee', 'pate a tarte', 'pate filo', 'feuille de brick'], ['gluten', 'lactose'], { rayon: 'Crèmerie', lieu: 'frais' }],
  ['pate_pizza', 'Pâte à pizza', 'feculent', 'pièce', ['pate a pizza'], ['gluten'], { rayon: 'Crèmerie', lieu: 'frais' }],

  ['tomates', 'Tomates', 'legume', 'g', ['tomate', 'tomate cerise']],
  ['courgettes', 'Courgettes', 'legume', 'pièce', ['courgette']],
  ['poivrons', 'Poivrons', 'legume', 'pièce', ['poivron']],
  ['oignons', 'Oignons', 'legume', 'pièce', ['oignon', 'echalote']],
  ['ail', 'Ail', 'legume', 'gousse', ['ail']],
  ['carottes', 'Carottes', 'legume', 'pièce', ['carotte']],
  ['champignons', 'Champignons', 'legume', 'g', ['champignon', 'champignon de paris']],
  ['epinards', 'Épinards', 'legume', 'g', ['epinard', 'pousse d epinard']],
  ['brocolis', 'Brocolis', 'legume', 'g', ['brocoli']],
  ['haricots_verts', 'Haricots verts', 'legume', 'g', ['haricot vert']],
  ['salade', 'Salade', 'legume', 'g', ['salade', 'laitue', 'mache', 'roquette', 'batavia', 'mesclun']],
  ['concombre', 'Concombre', 'legume', 'pièce', ['concombre']],
  ['avocat', 'Avocat', 'legume', 'pièce', ['avocat']],
  ['poireaux', 'Poireaux', 'legume', 'pièce', ['poireau']],
  ['aubergine', 'Aubergine', 'legume', 'pièce', ['aubergine']],
  ['petits_pois', 'Petits pois', 'legume', 'g', ['petit pois'], [], { rayon: 'Surgelés' }],
  ['puree_celeri', 'Purée de céleri', 'legume', 'g', ['puree de celeri', 'puree celeri'], ['celeri'], { rayon: 'Surgelés', lieu: 'congel' }],
  ['mais', 'Maïs', 'legume', 'g', ['mais doux', 'mais'], [], { rayon: 'Épicerie' }],
  ['citron', 'Citron', 'fruit', 'pièce', ['citron']],
  ['herbes', 'Herbes fraîches', 'legume', 'pièce', ['persil', 'basilic', 'coriandre', 'ciboulette', 'menthe', 'herbe fraiche']],
  ['pommes', 'Pommes', 'fruit', 'pièce', ['pomme']],
  ['bananes', 'Bananes', 'fruit', 'pièce', ['banane']],

  ['lentilles', 'Lentilles', 'legumineuse', 'g', ['lentille', 'lentille corail']],
  ['pois_chiches', 'Pois chiches', 'legumineuse', 'g', ['pois chiche']],
  ['haricots_rouges', 'Haricots rouges', 'legumineuse', 'g', ['haricot rouge', 'kidney']],
  ['tofu', 'Tofu', 'legumineuse', 'g', ['tofu'], ['soja'], { rayon: 'Crèmerie' }],

  ['poulet', 'Poulet', 'viande', 'g', ['poulet', 'volaille', 'dinde', 'escalope', 'aiguillette']],
  ['boeuf_hache', 'Bœuf haché', 'viande', 'g', ['steak hache', 'boeuf hache', 'viande hachee', 'hache']],
  ['lardons', 'Lardons', 'viande', 'g', ['lardon', 'bacon', 'poitrine fumee'], [], { porc: true }],
  ['jambon', 'Jambon', 'viande', 'g', ['jambon'], [], { porc: true }],
  ['chorizo', 'Chorizo', 'viande', 'g', ['chorizo'], [], { porc: true }],
  ['saucisses', 'Saucisses', 'viande', 'pièce', ['saucisse', 'chipolata', 'merguez', 'knack'], [], { porc: true }],

  ['boeuf', 'Bœuf', 'viande', 'g', ['boeuf', 'steak de boeuf', 'viande a fondue', 'fondue bourguignonne', 'entrecote', 'bavette', 'bourguignon'], [], { vague: true }],
  ['abats', 'Rognons et abats', 'viande', 'g', ['rognon', 'abat', 'foie de veau', 'foie de volaille', 'gesier'], [], { vague: true }],
  ['porc', 'Porc', 'viande', 'g', ['porc', 'filet mignon'], [], { porc: true, vague: true }],
  ['viandes', 'Autre viande (veau, agneau, canard…)', 'viande', 'g', ['viande', 'veau', 'agneau', 'canard', 'gigot', 'lapin'], [], { vague: true }],

  ['saumon', 'Saumon', 'poisson', 'g', ['saumon'], ['poisson']],
  ['thon', 'Thon', 'poisson', 'g', ['thon'], ['poisson'], { rayon: 'Épicerie', type: 'epicerie', lieu: 'reserve' }],
  ['poisson_conserve', 'Maquereaux, sardines en conserve', 'poisson', 'g', ['maquereau', 'sardine', 'anchois'], ['poisson'], { rayon: 'Épicerie', type: 'epicerie', lieu: 'reserve', vague: true }],
  ['poisson_fume', 'Saumon ou truite fumés', 'poisson', 'g', ['saumon fume', 'truite fumee', 'truite fume'], ['poisson'], { lieu: 'frais', vague: true, debut: ['saumon fume', 'truite fumee', 'truite fume'] }],
  ['cabillaud', 'Poisson blanc', 'poisson', 'g', ['cabillaud', 'colin', 'merlu', 'lieu', 'poisson blanc', 'filet de poisson'], ['poisson'], { rayon: 'Surgelés' }],
  ['crevettes', 'Crevettes', 'poisson', 'g', ['crevette', 'gamba'], ['crustaces']],

  ['oeufs', 'Œufs', 'oeuf', 'pièce', ['oeuf'], ['oeuf']],
  ['lait', 'Lait', 'laitier', 'ml', ['lait', 'demi ecreme'], ['lactose']],
  ['creme', 'Crème', 'laitier', 'ml', ['creme', 'creme fraiche', 'creme liquide', 'creme epaisse'], ['lactose']],
  ['beurre', 'Beurre', 'laitier', 'g', ['beurre'], ['lactose']],
  ['yaourts', 'Yaourts, fromage blanc, faisselle', 'laitier', 'pièce', ['yaourt', 'yogourt', 'yoghourt', 'fromage blanc', 'faisselle', 'skyr'], ['lactose'], { lieu: 'frais' }],
  ['fromage_rape', 'Fromage râpé', 'fromage', 'g', ['fromage', 'fromage rape', 'emmental', 'gruyere', 'comte', 'cheddar', 'rape'], ['lactose']],
  ['mozzarella', 'Mozzarella', 'fromage', 'g', ['mozzarella', 'burrata'], ['lactose']],
  ['feta', 'Feta', 'fromage', 'g', ['feta'], ['lactose']],
  ['fromage', 'Fromage à la coupe ou en portion', 'fromage', 'g', ['mimolette', 'brie', 'camembert', 'coulommiers', 'roquefort', 'raclette', 'reblochon', 'munster', 'saint nectaire', 'cantal', 'gouda', 'edam', 'tomme', 'morbier'], ['lactose'], { vague: true }],
  ['parmesan', 'Parmesan', 'fromage', 'g', ['parmesan', 'grana padano', 'parmigiano'], ['lactose']],
  ['chevre', 'Chèvre', 'fromage', 'g', ['chevre', 'fromage de chevre', 'buche de chevre'], ['lactose']],

  ['tomates_concassees', 'Sauce tomate', 'epicerie', 'g', ['tomate concassee', 'coulis de tomate', 'passata', 'sauce tomate', 'puree de tomate', 'tomate pelee', 'pulpe de tomate'], [], { type: 'sauce', lieu: 'reserve', entame: 'frais' }],
  ['lait_coco', 'Lait de coco', 'epicerie', 'ml', ['lait de coco', 'creme de coco']],
  ['pesto', 'Pesto', 'epicerie', 'g', ['pesto'], ['lactose', 'fruits_a_coque'], { type: 'sauce', lieu: 'reserve', entame: 'frais' }],
  ['sauce_soja', 'Sauce soja', 'epicerie', 'ml', ['sauce soja', 'soja sale', 'tamari'], ['soja', 'gluten'], { type: 'sauce', lieu: 'reserve', entame: 'frais' }],
  ['curry', 'Curry', 'epicerie', 'g', ['curry', 'garam masala']],
  ['olives', 'Olives', 'epicerie', 'g', ['olive'], [], { type: 'aperitif' }],
  ['bouillon', 'Bouillon', 'epicerie', 'pièce', ['bouillon', 'cube'], [], {}],
  ['cafe', 'Café', 'epicerie', 'g', ['cafe', 'cafe moulu', 'cafe en grain', 'capsule de cafe', 'dosette de cafe', 'expresso', 'espresso', 'nespresso']],
  ['chips', 'Chips', 'epicerie', 'g', ['chips', 'chip', 'lay s', 'lays', 'pringles', 'tyrrells', 'doritos', 'nachos'], [], { type: 'chips' }],
  ['cereales', 'Céréales du petit déjeuner', 'epicerie', 'g', ['muesli', 'granola', 'cruesli', 'corn flake', 'cornflake', 'flocon d avoine', 'flocon de cereale', 'petale de ble', 'petale de mais',
    'porridge', 'barre de cereale', 'barre cereale', 'chocapic', 'weetabix', 'special k', 'kellogg', 'kellogg s', 'cheerio', 'frostie', 'coco pop', 'miel pop', 'cereale petit dejeuner'], ['gluten', 'fruits_a_coque', 'lactose'],
    { type: 'cereales', vague: true, debut: ['cereale', 'miel pop'] }],
  ['aperitif', 'Biscuits et graines apéritif', 'epicerie', 'g', ['biscuit aperitif', 'biscuit apero', 'melange aperitif', 'melange apero', 'cracker', 'bretzel', 'tuc', 'curly', 'monster munch', 'cacahuete', 'pistache', 'noix de cajou', 'gressin'], ['gluten', 'fruits_a_coque', 'arachide'],
    { type: 'aperitif', vague: true, debut: ['gateau aperitif', 'gateau apero', 'aperitif', 'apero', 'biscuit aperitif', 'biscuit apero', 'cracker', 'bretzel', 'tuc', 'curly', 'monster munch', 'cacahuete', 'gressin'] }],
  // Options : type = groupe affiché dans le stock (sinon cat) ; lieu = place par défaut (reserve = cellier s'il existe, sinon placard) ;
  // entame = où va le produit une fois ouvert ; vague = famille large, « du quotidien » se retient alors par nom ; debut = reconnu en début de nom seulement.
  ['confiture', 'Confiture', 'epicerie', 'g', ['confiture', 'marmelade'], [], { lieu: 'reserve', vague: true }],
  ['miel', 'Miel', 'epicerie', 'g', ['pot de miel', 'lune de miel'], [], { lieu: 'reserve', entame: 'placard', vague: true, debut: ['miel'] }],
  ['sauces', 'Ketchup, mayonnaise et autres sauces', 'epicerie', 'g', ['ketchup', 'mayonnaise', 'vinaigrette', 'tabasco', 'sriracha'], [], { type: 'sauce', lieu: 'reserve', entame: 'frais', vague: true }],
  ['raviolis', 'Raviolis en conserve', 'epicerie', 'g', ['ravioli'], ['gluten'], { lieu: 'reserve', vague: true }],
  ['fruits_sirop', 'Fruits au sirop', 'epicerie', 'g', ['au sirop', 'doux du verger'], [], { lieu: 'reserve', vague: true }],
  // Ajoutés en version 31. Reconnus en début de nom : « yaourt à la fraise » reste un yaourt.
  ['clementines', 'Clémentines, mandarines', 'fruit', 'pièce', ['clementine', 'mandarine'], [], { vague: true,
    debut: ['clementine', 'mandarine'] }],
  ['oranges', 'Oranges, pamplemousses', 'fruit', 'pièce', [], [], { vague: true,
    debut: ['orange', 'pamplemousse', 'pomelo'] }],
  ['poires', 'Poires', 'fruit', 'pièce', [], [], { vague: true,
    debut: ['poire'] }],
  ['raisin', 'Raisin', 'fruit', 'g', [], [], { vague: true,
    debut: ['raisin'] }],
  ['fraises', 'Fraises, framboises, fruits rouges', 'fruit', 'g', [], [], { vague: true,
    debut: ['fraise', 'framboise', 'myrtille', 'mure', 'groseille', 'cassis', 'cerise', 'fruit rouge'] }],
  ['peches', 'Pêches, abricots, prunes', 'fruit', 'pièce', [], [], { vague: true,
    debut: ['peche', 'nectarine', 'brugnon', 'abricot', 'prune', 'mirabelle'] }],
  ['exotiques', 'Kiwis, ananas, mangues, melons', 'fruit', 'pièce', [], [], { vague: true,
    debut: ['kiwi', 'ananas', 'mangue', 'melon', 'pasteque', 'litchi', 'grenade', 'kaki', 'papaye', 'fruit de la passion'] }],
  ['fruits', 'Autre fruit', 'fruit', 'pièce', [], [], { vague: true,
    debut: ['fruit', 'figue', 'salade de fruit', 'coing', 'rhubarbe'] }],
  ['choux', 'Choux, chou-fleur', 'legume', 'pièce', [], [], { vague: true,
    debut: ['chou', 'chou fleur', 'chou de bruxelles'] }],
  ['courges', 'Courges, potiron, butternut', 'legume', 'pièce', [], [], { vague: true,
    debut: ['courge', 'potiron', 'potimarron', 'butternut', 'citrouille'] }],
  ['celeri', 'Céleri', 'legume', 'pièce', [], ['celeri'], { vague: true, debut: ['celeri'] }],
  ['racines', 'Navets, betteraves, radis', 'legume', 'pièce', [], [], { vague: true,
    debut: ['navet', 'betterave', 'panais', 'radis', 'topinambour', 'rutabaga', 'patate douce'] }],
  ['legumes', 'Autre légume', 'legume', 'g', [], [], { vague: true,
    debut: ['legume', 'endive', 'fenouil', 'artichaut', 'asperge', 'blette', 'ratatouille', 'macedoine', 'jardiniere', 'poelee de legumes', 'poelee legumes', 'salsifis', 'coeur de palmier'] }],
  ['haricots_blancs', 'Haricots blancs, flageolets, pois cassés', 'legumineuse', 'g', [], [], { vague: true,
    debut: ['haricot blanc', 'flageolet', 'feve', 'pois casse', 'coco de paimpol'] }],
  ['charcuterie', 'Saucisson, pâté, autre charcuterie', 'viande', 'g', [], [], { vague: true, porc: true,
    debut: ['saucisson', 'pate de campagne', 'pate de foie', 'pate en croute', 'rillette', 'terrine', 'salami', 'rosette', 'mortadelle', 'coppa', 'bresaola', 'foie gras', 'boudin', 'andouille', 'andouillette'] }],
  ['poissons', 'Autre poisson', 'poisson', 'g', ['poisson', 'croquette de poisson'], ['poisson'], { vague: true,
    debut: ['truite', 'dorade', 'daurade', 'sole', 'bar', 'limande', 'raie'] }],
  ['coquillages', 'Moules, huîtres, Saint-Jacques', 'poisson', 'g', [], ['mollusques'], { vague: true,
    debut: ['fruit de mer', 'moule', 'huitre', 'coquille saint jacque', 'saint jacque', 'noix de saint jacque', 'bulot', 'palourde', 'calamar', 'encornet'] }],
  ['desserts', 'Desserts lactés', 'laitier', 'pièce', [], ['lactose', 'oeuf'], { vague: true, lieu: 'frais',
    debut: ['creme dessert', 'danette', 'mousse au chocolat', 'flan', 'riz au lait', 'petit suisse', 'liegeois', 'ile flottante', 'panna cotta'] }],
  ['glaces', 'Glaces et sorbets', 'laitier', 'pièce', [], ['lactose', 'fruits_a_coque'], { vague: true, lieu: 'congel', rayon: 'Surgelés',
    debut: ['glace', 'creme glacee', 'sorbet', 'esquimau', 'magnum', 'buche glacee'] }],
  ['biscuits', 'Biscuits, gâteaux, brioche', 'epicerie', 'pièce', ['gateau', 'biscuit'], ['gluten', 'lactose', 'oeuf', 'fruits_a_coque'], { vague: true,
    debut: ['biscuit', 'langue de chat', 'gateau', 'cookie', 'madeleine', 'petit beurre', 'sable', 'gaufre', 'gaufrette', 'brioche', 'palmier', 'pain d epice', 'speculoos', 'boudoir', 'cake'] }],
  ['chocolat', 'Chocolat, bonbons, pâte à tartiner', 'epicerie', 'g', [], ['lactose', 'fruits_a_coque', 'soja', 'gluten'], { vague: true,
    debut: ['chocolat', 'tablette de chocolat', 'cacao', 'nutella', 'pate a tartiner', 'bonbon', 'haribo', 'fraise tagada', 'pate de fruit', 'pate d amande', 'papillote chocolat'] }],
  ['the', 'Thé, infusions', 'epicerie', 'pièce', [], [], { vague: true,
    debut: ['the', 'infusion', 'tisane', 'verveine', 'camomille', 'rooibos'] }],
  ['compotes', 'Compotes', 'epicerie', 'pièce', [], [], { vague: true,
    debut: ['compote', 'pom pote', 'puree de pomme', 'puree de fruit'] }],
  ['fruits_secs', 'Fruits secs (raisins secs, dattes, pruneaux…)', 'epicerie', 'g', [], ['sulfites'], { vague: true,
    debut: ['fruit sec', 'raisin sec', 'abricot sec', 'figue seche', 'pruneau', 'datte'] }],
  ['soupes', 'Soupes', 'epicerie', 'ml', [], ['gluten', 'lactose', 'celeri'], { vague: true, lieu: 'reserve',
    debut: ['soupe', 'veloute', 'potage', 'veloute de legumes'] }],
  ['alcools', 'Vin, bière, cidre', 'epicerie', 'ml', [], ['sulfites', 'gluten'], { vague: true, type: 'boisson', lieu: 'reserve',
    debut: ['vin', 'biere', 'cidre', 'champagne', 'porto', 'cremant'] }],
  ['boissons', 'Eau, jus, sodas, sirops', 'epicerie', 'ml', [], [], { vague: true, type: 'boisson', lieu: 'reserve',
    debut: ['boisson', 'jus', 'eau', 'limonade', 'soda', 'coca', 'coca cola', 'orangina', 'ice tea', 'sirop', 'nectar'] }],
  ['noix', 'Noix / amandes', 'epicerie', 'g', ['noix', 'amande', 'noisette', 'cajou', 'pistache'], ['fruits_a_coque']],

  // Pour les animaux : jamais proposé dans les idées ni les menus (voir dispo).
  ['animaux', 'Croquettes, pâtée, friandises', 'animaux', 'g', ['croquette', 'patee', 'pedigree', 'whiska', 'friskie', 'royal canin', 'frolic', 'sheba', 'purina'], [], { lieu: 'reserve', vague: true }],
  ['animaux_congel', 'Os à moelle, viande pour animaux', 'animaux', 'pièce', ['os a moelle', 'os a ronger'], [], { lieu: 'congel', vague: true }],

  ['sel', 'Sel', 'basique', 'g', ['sel']],
  ['poivre', 'Poivre', 'basique', 'g', ['poivre']],
  ['huile', 'Huile', 'basique', 'ml', ['huile', 'huile d olive', 'huile de tournesol']],
  ['vinaigre', 'Vinaigre', 'basique', 'ml', ['vinaigre', 'balsamique']],
  ['moutarde', 'Moutarde', 'basique', 'g', ['moutarde'], ['moutarde'], { type: 'sauce', lieu: 'reserve', entame: 'frais' }],
  ['sucre', 'Sucre', 'basique', 'g', ['sucre']],
  ['farine', 'Farine', 'basique', 'g', ['farine'], ['gluten']],
  ['epices', 'Épices', 'basique', 'g', ['epice', 'paprika', 'cumin', 'herbe de provence', 'piment']],
].map(([id, nom, cat, unite, mots = [], allergenes = [], opt = {}]) => ({
  id, nom, cat, unite, mots, allergenes, porc: !!opt.porc, rayon: opt.rayon || RAYONS[cat], transforme: TRANSFORMES.includes(id),
  type: opt.type || cat, lieu: opt.lieu, entame: opt.entame, vague: !!opt.vague, debut: opt.debut || [],
}));

// Registres des menus. Léger : soupes, salades, légumes et poissons (un style de plat, pas une promesse nutritionnelle).
const LEGERES = new Set(['salade_grecque', 'wraps_thon', 'salade_lentilles', 'buddha_bowl', 'tofu_brocolis', 'saumon_haricots', 'papillote',
  'poulet_citron', 'omelette_champi', 'shakshuka', 'veloute_courgettes', 'veloute_carottes', 'taboule', 'salade_pois_chiches', 'salade_thon_haricots',
  'wraps_pois_chiches', 'bowl_haricots', 'gaspacho', 'tartines_thon', 'salade_carottes_pommes', 'salade_chevre_noix', 'courgettes_crues',
  'saumon_brocolis', 'poisson_provencale']);
const SANS_CUISSON = new Set(['wraps_thon', 'salade_grecque', 'taboule', 'salade_pois_chiches', 'salade_thon_haricots', 'tomates_mozza',
  'wraps_pois_chiches', 'wraps_jambon', 'bowl_haricots', 'gaspacho', 'tartines_chevre', 'tartines_thon', 'salade_carottes_pommes',
  'salade_chevre_noix', 'courgettes_crues']);

// Recettes : [id, nom, minutes, ingrédients [[id, q]], ingrédients de placard, étapes]
const RECETTES = [
  ['carbonara', 'Pâtes carbonara', 20, [['pates', 100], ['lardons', 50], ['oeufs', 1], ['parmesan', 20]], ['sel', 'poivre'], [
    'Cuire les pâtes dans l\'eau salée.', 'Faire dorer les lardons à sec.', 'Battre œufs + parmesan + poivre.',
    'Hors du feu, mélanger pâtes égouttées, lardons et œufs avec un peu d\'eau de cuisson.']],
  ['pesto_tomates', 'Pâtes au pesto et tomates', 15, [['pates', 100], ['pesto', 30], ['tomates', 80], ['parmesan', 10]], ['sel'], [
    'Cuire les pâtes.', 'Couper les tomates.', 'Mélanger pâtes, pesto et tomates, parsemer de parmesan.']],
  ['pates_thon', 'Pâtes au thon à la tomate', 20, [['pates', 100], ['thon', 50], ['tomates_concassees', 100], ['oignons', 0.25], ['ail', 0.5]], ['huile', 'sel', 'poivre'], [
    'Cuire les pâtes.', 'Faire revenir oignon et ail, ajouter la sauce tomate 10 min.', 'Ajouter le thon émietté, mélanger aux pâtes.']],
  ['pates_saumon', 'Pâtes crème et saumon', 20, [['pates', 100], ['saumon', 80], ['creme', 50], ['citron', 0.25]], ['sel', 'poivre'], [
    'Cuire les pâtes.', 'Couper le saumon en dés, le saisir 3 min.', 'Ajouter crème et zeste de citron, mélanger aux pâtes.']],
  ['salade_pates', 'Salade de pâtes', 20, [['pates', 80], ['tomates', 80], ['mozzarella', 50], ['concombre', 0.25], ['pesto', 15]], ['huile', 'sel'], [
    'Cuire et refroidir les pâtes sous l\'eau froide.', 'Couper tomates, concombre, mozzarella.', 'Mélanger avec le pesto et un filet d\'huile.']],
  ['omelette_champi', 'Omelette aux champignons', 10, [['oeufs', 2], ['champignons', 80], ['fromage_rape', 20]], ['beurre', 'sel', 'poivre'], [
    'Faire revenir les champignons émincés.', 'Verser les œufs battus, parsemer de fromage.', 'Cuire à feu moyen, plier et servir.']],
  ['riz_cantonais', 'Riz cantonais express', 20, [['riz', 70], ['oeufs', 1], ['jambon', 40], ['petits_pois', 50], ['sauce_soja', 10]], ['huile'], [
    'Cuire le riz (ou utiliser un reste).', 'Brouiller les œufs dans une poêle huilée, réserver.', 'Sauter riz, petits pois, jambon en dés, œufs et sauce soja.']],
  ['riz_crevettes', 'Riz sauté aux crevettes', 20, [['riz', 70], ['crevettes', 80], ['petits_pois', 50], ['oeufs', 1], ['sauce_soja', 10]], ['huile', 'ail'], [
    'Cuire le riz.', 'Saisir les crevettes à l\'ail.', 'Ajouter riz, petits pois, œuf battu et sauce soja, sauter 3 min.']],
  ['poulet_curry', 'Poulet curry coco', 25, [['poulet', 120], ['lait_coco', 80], ['curry', 0], ['oignons', 0.5], ['riz', 70]], ['huile', 'sel'], [
    'Lancer le riz.', 'Dorer oignon et poulet en morceaux, ajouter le curry.', 'Verser le lait de coco, mijoter 10 min.']],
  ['poulet_citron', 'Poulet citron et semoule', 20, [['poulet', 120], ['citron', 0.5], ['semoule', 70], ['courgettes', 0.5]], ['huile', 'sel', 'poivre'], [
    'Verser l\'eau bouillante sur la semoule, couvrir 5 min.', 'Dorer poulet et courgette en dés.', 'Arroser de jus de citron, servir sur la semoule.']],
  ['wok_poulet', 'Wok de nouilles au poulet', 20, [['nouilles', 80], ['poulet', 100], ['poivrons', 0.5], ['carottes', 0.5], ['sauce_soja', 15]], ['huile', 'ail'], [
    'Cuire les nouilles.', 'Saisir le poulet en lamelles, puis les légumes émincés.', 'Ajouter nouilles et sauce soja, sauter 2 min.']],
  ['quesadillas_poulet', 'Quesadillas poulet-poivron', 15, [['tortillas', 2], ['poulet', 80], ['poivrons', 0.5], ['fromage_rape', 40]], ['huile', 'epices'], [
    'Poêler poulet et poivron en lamelles avec un peu d\'épices.', 'Garnir une tortilla, fromage, refermer.', 'Dorer 2 min de chaque côté.']],
  ['quesadillas_haricots', 'Quesadillas haricots rouges et maïs', 15, [['tortillas', 2], ['haricots_rouges', 80], ['mais', 40], ['fromage_rape', 40]], ['epices'], [
    'Écraser grossièrement les haricots avec les épices.', 'Garnir les tortillas de haricots, maïs, fromage.', 'Dorer à la poêle 2 min par face.']],
  ['wraps_thon', 'Wraps thon-crudités', 10, [['tortillas', 2], ['thon', 50], ['salade', 30], ['tomates', 60], ['mais', 30]], ['moutarde'], [
    'Mélanger thon, maïs et un peu de moutarde.', 'Garnir les tortillas de salade, tomates et thon.', 'Rouler et couper en deux.']],
  ['pizza_tortilla', 'Pizza tortilla', 15, [['tortillas', 1], ['tomates_concassees', 50], ['mozzarella', 50], ['jambon', 30], ['champignons', 40]], ['epices'], [
    'Préchauffer le four à 220 °C.', 'Étaler la sauce sur la tortilla, garnir.', 'Enfourner 8 à 10 min.']],
  ['croque', 'Croque-monsieur', 10, [['pain', 2], ['jambon', 40], ['fromage_rape', 30]], ['beurre'], [
    'Beurrer le pain, garnir de jambon et fromage.', 'Cuire à la poêle ou au four 5 min par face.']],
  ['tartines_avocat', 'Tartines avocat-œuf', 10, [['pain', 2], ['avocat', 0.5], ['oeufs', 1], ['citron', 0.25]], ['sel', 'poivre'], [
    'Griller le pain.', 'Écraser l\'avocat avec citron, sel, poivre.', 'Ajouter un œuf au plat ou mollet.']],
  ['salade_grecque', 'Salade grecque', 10, [['tomates', 120], ['concombre', 0.3], ['feta', 50], ['olives', 20], ['oignons', 0.25], ['pain', 1]], ['huile', 'vinaigre'], [
    'Couper tomates, concombre, oignon.', 'Ajouter feta et olives.', 'Assaisonner, servir avec du pain.']],
  ['salade_lentilles', 'Salade de lentilles', 25, [['lentilles', 60], ['carottes', 0.5], ['oignons', 0.25], ['oeufs', 1]], ['huile', 'vinaigre', 'moutarde'], [
    'Cuire les lentilles 20 min et les œufs 9 min.', 'Râper la carotte, émincer l\'oignon.', 'Mélanger avec une vinaigrette moutardée.']],
  ['buddha_bowl', 'Bowl quinoa pois chiches', 20, [['quinoa', 60], ['pois_chiches', 80], ['avocat', 0.5], ['carottes', 0.5]], ['huile', 'citron', 'sel'], [
    'Cuire le quinoa 12 min.', 'Égoutter les pois chiches, râper la carotte, trancher l\'avocat.', 'Disposer en bol, assaisonner huile-citron.']],
  ['curry_pois_chiches', 'Curry pois chiches et épinards', 25, [['pois_chiches', 120], ['epinards', 80], ['lait_coco', 60], ['tomates_concassees', 80], ['curry', 0], ['riz', 60]], ['huile', 'sel'], [
    'Lancer le riz.', 'Chauffer curry, sauce tomate et lait de coco.', 'Ajouter pois chiches puis épinards, cuire 10 min.']],
  ['dal', 'Dal de lentilles corail', 25, [['lentilles', 70], ['lait_coco', 60], ['tomates_concassees', 80], ['oignons', 0.5], ['curry', 0]], ['huile', 'sel'], [
    'Faire revenir l\'oignon avec le curry.', 'Ajouter lentilles, sauce tomate, lait de coco et 2 fois leur volume d\'eau.', 'Cuire 15-20 min en remuant.']],
  ['tofu_brocolis', 'Tofu sauté aux brocolis', 20, [['tofu', 100], ['brocolis', 120], ['sauce_soja', 15], ['riz', 70], ['ail', 0.5]], ['huile'], [
    'Lancer le riz.', 'Dorer le tofu en dés, ajouter brocolis et ail, 6 min.', 'Déglacer à la sauce soja.']],
  ['steak_pdt', 'Steak haché et poêlée de pommes de terre', 25, [['boeuf_hache', 120], ['pommes_de_terre', 200]], ['huile', 'sel', 'epices'], [
    'Couper les pommes de terre en petits dés, les poêler 20 min à couvert.', 'Cuire les steaks 2-3 min par face.']],
  ['chili', 'Chili express', 30, [['boeuf_hache', 100], ['haricots_rouges', 80], ['tomates_concassees', 100], ['oignons', 0.5], ['mais', 30], ['riz', 60]], ['huile', 'epices', 'sel'], [
    'Lancer le riz.', 'Dorer oignon et viande avec les épices.', 'Ajouter sauce tomate, haricots, maïs, mijoter 15 min.']],
  ['saucisses_poelee', 'Poêlée saucisses et légumes', 25, [['saucisses', 1.5], ['poivrons', 0.5], ['oignons', 0.5], ['pommes_de_terre', 150]], ['huile', 'sel'], [
    'Poêler les pommes de terre en dés 10 min.', 'Ajouter saucisses en tronçons, poivron et oignon.', 'Cuire encore 10 min.']],
  ['saumon_haricots', 'Saumon poêlé et haricots verts', 20, [['saumon', 130], ['haricots_verts', 150], ['citron', 0.25], ['riz', 60]], ['huile', 'sel'], [
    'Cuire riz et haricots verts.', 'Saisir le saumon 4 min côté peau, 2 min de l\'autre.', 'Arroser de citron.']],
  ['papillote', 'Papillote de poisson et courgettes', 25, [['cabillaud', 130], ['courgettes', 0.5], ['citron', 0.25], ['riz', 60]], ['huile', 'sel', 'poivre'], [
    'Four à 200 °C, lancer le riz.', 'Sur papier cuisson : courgette en rondelles, poisson, citron, huile.', 'Fermer, enfourner 15 min.']],
  ['gnocchis_tomate', 'Gnocchis poêlés tomate-mozza', 15, [['gnocchis', 150], ['tomates_concassees', 100], ['mozzarella', 60]], ['huile', 'epices'], [
    'Dorer les gnocchis à la poêle 5 min.', 'Ajouter la sauce tomate, chauffer.', 'Garnir de mozzarella, couvrir 2 min.']],
  ['shakshuka', 'Shakshuka', 25, [['oeufs', 2], ['tomates_concassees', 150], ['poivrons', 0.5], ['oignons', 0.5], ['pain', 1]], ['huile', 'epices', 'sel'], [
    'Faire revenir oignon et poivron.', 'Ajouter sauce tomate et épices, 10 min.', 'Creuser des puits, casser les œufs, couvrir 5 min.']],
  ['oeufs_cocotte', 'Œufs cocotte aux épinards', 15, [['oeufs', 2], ['epinards', 60], ['creme', 30], ['pain', 1]], ['sel', 'poivre'], [
    'Four à 180 °C.', 'Répartir épinards et crème en ramequins, casser les œufs dessus.', 'Cuire 10 min au bain-marie, servir avec du pain.']],
  ['tarte_fine', 'Tarte fine tomate-chèvre', 30, [['pate_feuilletee', 0.25], ['tomates', 120], ['chevre', 40]], ['moutarde', 'huile', 'epices'], [
    'Four à 200 °C.', 'Étaler la pâte, badigeonner de moutarde.', 'Disposer tomates et chèvre, cuire 20 min.']],
  ['veloute_courgettes', 'Velouté de courgettes', 25, [['courgettes', 1], ['oignons', 0.25], ['bouillon', 0.25], ['chevre', 20]], ['huile', 'sel'], [
    'Faire revenir l\'oignon, ajouter courgettes en dés.', 'Couvrir d\'eau + bouillon, cuire 15 min.', 'Mixer avec le chèvre.']],
  ['veloute_carottes', 'Velouté carottes-coco', 25, [['carottes', 2], ['lait_coco', 50], ['oignons', 0.25], ['bouillon', 0.25]], ['huile', 'sel', 'epices'], [
    'Faire revenir l\'oignon, ajouter les carottes en rondelles.', 'Couvrir d\'eau + bouillon, cuire 20 min.', 'Mixer avec le lait de coco.']],
  // Sans cuisson : rien à faire chauffer (au plus une bouilloire).
  ['taboule', 'Taboulé tomate-concombre', 15, [['semoule', 60], ['tomates', 100], ['concombre', 0.25], ['herbes', 0.25], ['citron', 0.5]], ['huile', 'sel', 'poivre'], [
    'Verser de l\'eau bouillante à hauteur sur la semoule, couvrir 5 min, égrener.', 'Couper tomates et concombre en petits dés, ciseler les herbes.', 'Mélanger avec le jus de citron et l\'huile.']],
  ['salade_pois_chiches', 'Salade de pois chiches à la feta', 10, [['pois_chiches', 120], ['tomates', 80], ['concombre', 0.25], ['feta', 40], ['citron', 0.25]], ['huile', 'sel', 'poivre'], [
    'Rincer et égoutter les pois chiches en conserve.', 'Couper tomates, concombre et feta en dés.', 'Mélanger, arroser de citron et d\'huile.']],
  ['salade_thon_haricots', 'Salade thon, haricots rouges et maïs', 10, [['thon', 60], ['haricots_rouges', 80], ['mais', 40], ['tomates', 80], ['oignons', 0.25]], ['huile', 'vinaigre', 'sel'], [
    'Rincer et égoutter haricots et maïs en conserve.', 'Couper les tomates, émincer l\'oignon.', 'Mélanger avec le thon émietté et assaisonner.']],
  ['tomates_mozza', 'Tomates-mozzarella au pesto', 10, [['tomates', 150], ['mozzarella', 60], ['pesto', 15], ['pain', 2]], ['huile', 'sel'], [
    'Trancher tomates et mozzarella, les alterner dans l\'assiette.', 'Ajouter le pesto et un filet d\'huile.', 'Servir avec du pain.']],
  ['wraps_pois_chiches', 'Wraps pois chiches écrasés et carotte', 15, [['tortillas', 2], ['pois_chiches', 100], ['carottes', 0.5], ['salade', 30], ['citron', 0.25]], ['huile', 'sel', 'epices'], [
    'Écraser les pois chiches en conserve à la fourchette avec citron, huile et épices.', 'Râper la carotte.', 'Tartiner les tortillas, garnir de carotte et salade, rouler.']],
  ['wraps_jambon', 'Wraps jambon-crudités', 10, [['tortillas', 2], ['jambon', 60], ['salade', 30], ['tomates', 60], ['fromage_rape', 20]], ['moutarde'], [
    'Étaler un peu de moutarde sur les tortillas.', 'Garnir de jambon, salade, tomates et fromage.', 'Rouler et couper en deux.']],
  ['bowl_haricots', 'Bowl haricots rouges, avocat et maïs', 10, [['haricots_rouges', 100], ['avocat', 0.5], ['mais', 50], ['tomates', 80], ['citron', 0.25]], ['huile', 'sel', 'epices'], [
    'Rincer et égoutter haricots et maïs en conserve.', 'Couper avocat et tomates.', 'Disposer en bol, assaisonner citron, huile et épices.']],
  ['gaspacho', 'Gaspacho et tartines de chèvre', 15, [['tomates', 250], ['concombre', 0.25], ['poivrons', 0.25], ['ail', 0.25], ['pain', 2], ['chevre', 30]], ['huile', 'vinaigre', 'sel'], [
    'Couper tomates, concombre, poivron et ail.', 'Mixer avec huile, vinaigre et sel, ajouter un peu d\'eau froide si besoin.', 'Servir frais avec du pain et du chèvre.']],
  ['tartines_chevre', 'Tartines chèvre-tomate aux herbes', 10, [['pain', 3], ['chevre', 50], ['tomates', 80], ['herbes', 0.25]], ['huile', 'poivre'], [
    'Tartiner le pain de chèvre.', 'Ajouter des rondelles de tomate et les herbes ciselées.', 'Terminer par un filet d\'huile et du poivre.']],
  ['tartines_thon', 'Tartines thon-concombre', 10, [['pain', 3], ['thon', 60], ['yaourts', 0.25], ['concombre', 0.25], ['citron', 0.25]], ['sel', 'poivre'], [
    'Mélanger thon, yaourt et citron.', 'Tartiner le pain.', 'Couvrir de fines rondelles de concombre.']],
  ['salade_carottes_pommes', 'Salade carottes, pomme et pois chiches', 15, [['carottes', 1], ['pommes', 0.5], ['pois_chiches', 100], ['citron', 0.25], ['pain', 1]], ['huile', 'sel'], [
    'Râper les carottes, couper la pomme en petits dés.', 'Ajouter les pois chiches en conserve égouttés.', 'Assaisonner citron-huile, servir avec du pain.']],
  ['salade_chevre_noix', 'Salade verte chèvre, pomme et noix', 10, [['salade', 60], ['chevre', 40], ['pommes', 0.5], ['noix', 15], ['pain', 2]], ['huile', 'vinaigre', 'sel'], [
    'Laver la salade, couper la pomme et le chèvre.', 'Mélanger avec les noix et une vinaigrette.', 'Servir avec du pain.']],
  ['courgettes_crues', 'Courgettes râpées à la feta', 10, [['courgettes', 1], ['feta', 50], ['citron', 0.25], ['herbes', 0.25], ['pain', 2]], ['huile', 'poivre'], [
    'Râper les courgettes crues.', 'Ajouter feta émiettée, herbes, citron et huile.', 'Servir avec du pain.']],
  // Repas complets : viande, poisson, œufs ou légumineuses + légumes + féculent.
  ['poulet_four', 'Poulet au four, pommes de terre et carottes', 45, [['poulet', 130], ['pommes_de_terre', 200], ['carottes', 1], ['oignons', 0.5]], ['huile', 'sel', 'epices'], [
    'Four à 200 °C.', 'Couper pommes de terre et carottes en petits morceaux, l\'oignon en quartiers.', 'Mélanger sur une plaque avec le poulet, l\'huile et les épices.', 'Enfourner 35 min, jusqu\'à ce que le poulet soit cuit à cœur.']],
  ['poulet_basquaise', 'Poulet basquaise et riz', 40, [['poulet', 130], ['poivrons', 0.75], ['tomates_concassees', 120], ['oignons', 0.5], ['riz', 60]], ['huile', 'sel', 'epices'], [
    'Dorer le poulet en morceaux, réserver.', 'Faire revenir oignon et poivrons 5 min.', 'Ajouter sauce tomate et poulet, mijoter 20 min.', 'Pendant ce temps, cuire le riz.']],
  ['poulet_poireaux', 'Poulet aux poireaux et riz', 35, [['poulet', 120], ['poireaux', 1], ['creme', 40], ['riz', 60]], ['huile', 'sel', 'poivre'], [
    'Lancer le riz.', 'Faire fondre les poireaux émincés 10 min.', 'Ajouter le poulet en morceaux, cuire 12 min.', 'Verser la crème, laisser épaissir 3 min.']],
  ['hachis_parmentier', 'Hachis parmentier aux carottes et salade', 45, [['boeuf_hache', 100], ['pommes_de_terre', 220], ['carottes', 0.5], ['oignons', 0.5], ['lait', 40], ['salade', 30]], ['huile', 'sel', 'poivre'], [
    'Cuire les pommes de terre en morceaux 15 min à l\'eau, les écraser avec le lait.', 'Faire revenir oignon, carotte râpée et viande 10 min.', 'Superposer viande et purée dans un plat, enfourner 15 min à 200 °C.', 'Servir avec la salade.']],
  ['bolognaise', 'Pâtes bolognaise aux légumes', 35, [['pates', 80], ['boeuf_hache', 90], ['carottes', 0.5], ['courgettes', 0.5], ['tomates_concassees', 120], ['oignons', 0.5]], ['huile', 'sel', 'poivre'], [
    'Faire revenir oignon, carotte et courgette en petits dés.', 'Ajouter la viande et la dorer.', 'Verser la sauce tomate, mijoter 20 min.', 'Cuire les pâtes et servir avec la sauce.']],
  ['boulettes_semoule', 'Boulettes, courgettes et semoule', 35, [['boeuf_hache', 110], ['courgettes', 0.75], ['tomates_concassees', 100], ['semoule', 60]], ['huile', 'sel', 'epices'], [
    'Former des petites boulettes avec la viande et les épices, les dorer.', 'Ajouter courgettes en dés et sauce tomate, mijoter 20 min.', 'Verser l\'eau bouillante sur la semoule, couvrir 5 min.']],
  ['courgettes_farcies', 'Courgettes farcies et riz', 45, [['courgettes', 1], ['boeuf_hache', 100], ['tomates_concassees', 80], ['oignons', 0.25], ['riz', 60]], ['huile', 'sel', 'epices'], [
    'Four à 200 °C. Couper les courgettes en deux, les creuser.', 'Mélanger viande, oignon, chair des courgettes et épices, garnir.', 'Napper de sauce tomate, enfourner 35 min.', 'Cuire le riz pendant ce temps.']],
  ['saucisses_lentilles', 'Saucisses, lentilles et pommes de terre', 40, [['saucisses', 1.5], ['lentilles', 60], ['carottes', 1], ['pommes_de_terre', 120], ['oignons', 0.5]], ['huile', 'sel'], [
    'Faire revenir oignon et carottes en rondelles.', 'Ajouter lentilles, pommes de terre en dés et 3 fois leur volume d\'eau, cuire 25 min.', 'Dorer les saucisses à la poêle, les ajouter pour finir.']],
  ['gratin_jambon', 'Gratin de pâtes jambon-brocolis', 40, [['pates', 70], ['jambon', 50], ['brocolis', 150], ['creme', 40], ['fromage_rape', 25]], ['sel', 'poivre'], [
    'Cuire pâtes et brocolis dans la même eau.', 'Mélanger avec le jambon en dés et la crème dans un plat.', 'Parsemer de fromage, enfourner 15 min à 200 °C.']],
  ['saumon_brocolis', 'Saumon au four, brocolis et riz', 30, [['saumon', 130], ['brocolis', 180], ['citron', 0.25], ['riz', 60]], ['huile', 'sel', 'poivre'], [
    'Four à 200 °C, lancer le riz.', 'Disposer saumon et petits bouquets de brocoli sur une plaque, huiler.', 'Enfourner 15 à 18 min, arroser de citron.']],
  ['poisson_provencale', 'Poisson à la provençale et semoule', 35, [['cabillaud', 130], ['tomates', 120], ['courgettes', 0.5], ['ail', 0.5], ['semoule', 60]], ['huile', 'sel', 'epices'], [
    'Four à 200 °C.', 'Faire revenir courgette, tomates et ail 8 min.', 'Verser dans un plat, poser le poisson dessus, enfourner 18 min.', 'Préparer la semoule à l\'eau bouillante.']],
  ['poisson_poireaux', 'Gratin de poisson, poireaux et pommes de terre', 45, [['cabillaud', 120], ['poireaux', 1], ['pommes_de_terre', 180], ['creme', 50]], ['huile', 'sel', 'poivre'], [
    'Cuire les pommes de terre en rondelles 12 min à l\'eau.', 'Faire fondre les poireaux émincés 10 min.', 'Superposer pommes de terre, poireaux et poisson, verser la crème.', 'Enfourner 20 min à 200 °C.']],
  ['curry_crevettes', 'Curry de crevettes, petits pois et riz', 30, [['crevettes', 100], ['petits_pois', 80], ['carottes', 0.5], ['lait_coco', 70], ['curry', 0], ['riz', 60]], ['huile', 'sel'], [
    'Lancer le riz.', 'Faire revenir la carotte en fines rondelles 8 min.', 'Ajouter curry, lait de coco et petits pois, cuire 8 min.', 'Ajouter les crevettes, cuire encore 5 min.']],
  ['tortilla_pdt', 'Tortilla pommes de terre-poivron et salade', 35, [['oeufs', 2], ['pommes_de_terre', 180], ['poivrons', 0.5], ['oignons', 0.25], ['salade', 40]], ['huile', 'sel', 'poivre'], [
    'Cuire à couvert pommes de terre, poivron et oignon en petits dés 18 min.', 'Verser les œufs battus, cuire 6 min à feu doux.', 'Retourner à l\'aide d\'une assiette, cuire 3 min, servir avec la salade.']],
  ['couscous_legumes', 'Couscous de légumes aux pois chiches', 40, [['semoule', 70], ['pois_chiches', 100], ['carottes', 1], ['courgettes', 0.5], ['tomates_concassees', 60], ['oignons', 0.25], ['bouillon', 0.25]], ['huile', 'sel', 'epices'], [
    'Faire revenir oignon et carottes avec les épices.', 'Couvrir d\'eau, ajouter bouillon et sauce tomate, cuire 15 min.', 'Ajouter courgettes et pois chiches, cuire 12 min.', 'Servir sur la semoule.']],
  ['parmentier_lentilles', 'Parmentier de lentilles aux carottes', 45, [['lentilles', 60], ['pommes_de_terre', 220], ['carottes', 1], ['tomates_concassees', 80], ['oignons', 0.5], ['lait', 40]], ['huile', 'sel', 'epices'], [
    'Cuire les pommes de terre à l\'eau, les écraser avec le lait.', 'Faire revenir oignon et carottes en petits dés, ajouter lentilles, sauce tomate et 2 fois leur volume d\'eau, cuire 20 min.', 'Couvrir de purée, enfourner 10 min à 200 °C.']],
  ['tofu_legumes', 'Riz sauté au tofu et légumes', 30, [['tofu', 100], ['riz', 60], ['carottes', 0.5], ['courgettes', 0.5], ['petits_pois', 50], ['sauce_soja', 15]], ['huile'], [
    'Cuire le riz.', 'Dorer le tofu en dés, réserver.', 'Sauter carotte et courgette en petits dés 8 min, ajouter les petits pois.', 'Remettre le tofu, ajouter riz et sauce soja, sauter 3 min.']],
].map(([id, nom, temps, ing, placard, etapes]) => ({
  id, nom, temps, ing: ing.map(([i, q]) => ({ i, q })), placard, etapes, leger: LEGERES.has(id), sansCuisson: SANS_CUISSON.has(id),
}));

// Modèles pour improviser avec ce qui reste dans les réserves.
const MODELES = [
  {
    id: 'omelette', titre: 'Omelette', temps: 10,
    base: [{ choix: ['oeufs'], q: 2 }],
    groupes: [{ ids: ['champignons', 'courgettes', 'poivrons', 'oignons', 'tomates', 'epinards', 'pommes_de_terre', 'poireaux', 'brocolis', 'petits_pois', 'herbes', 'lardons', 'jambon', 'chorizo', 'saumon', 'fromage_rape', 'feta', 'chevre', 'parmesan', 'mozzarella'], min: 1, max: 3 }],
    etapes: (b, g) => [`Couper ${g} en petits morceaux et les faire revenir 5 min (sauf fromage).`, 'Battre les œufs avec sel et poivre, verser dans la poêle.', 'Ajouter le fromage s\'il y en a, cuire à feu moyen et plier.'],
  },
  {
    id: 'poelee', titre: 'Poêlée', temps: 20,
    base: [{ choix: ['pates', 'riz', 'gnocchis', 'nouilles', 'semoule', 'quinoa', 'pommes_de_terre'], q: null }],
    groupes: [
      { ids: ['courgettes', 'poivrons', 'oignons', 'champignons', 'carottes', 'brocolis', 'haricots_verts', 'epinards', 'petits_pois', 'poireaux', 'aubergine', 'tomates', 'mais'], min: 1, max: 3 },
      { ids: ['poulet', 'lardons', 'jambon', 'chorizo', 'saucisses', 'boeuf_hache', 'crevettes', 'saumon', 'thon', 'tofu', 'pois_chiches', 'haricots_rouges', 'oeufs'], min: 0, max: 1 },
      { ids: ['tomates_concassees', 'creme', 'lait_coco', 'sauce_soja', 'pesto', 'fromage_rape', 'parmesan'], min: 0, max: 1 },
    ],
    etapes: (b, g) => [`Cuire ${b} (ou utiliser un reste).`, `Pendant ce temps, faire sauter ${g} à la poêle avec un filet d'huile, 8-10 min.`, 'Mélanger le tout, assaisonner, servir bien chaud.'],
  },
  {
    id: 'salade', titre: 'Salade composée', temps: 10,
    base: [],
    groupes: [
      { ids: ['tomates', 'concombre', 'salade', 'avocat', 'carottes', 'mais', 'poivrons', 'champignons', 'herbes'], min: 2, max: 4 },
      { ids: ['thon', 'oeufs', 'feta', 'mozzarella', 'chevre', 'pois_chiches', 'lentilles', 'jambon', 'poulet', 'saumon', 'crevettes', 'haricots_rouges', 'tofu', 'noix', 'olives'], min: 0, max: 2 },
      { ids: ['pates', 'riz', 'quinoa', 'semoule', 'pommes_de_terre'], min: 0, max: 1 },
    ],
    etapes: (b, g) => ['Cuire et refroidir ce qui doit l\'être (féculent, œufs, légumineuses).', `Couper ${g} en morceaux.`, 'Mélanger avec une vinaigrette huile-vinaigre-moutarde.'],
  },
  {
    id: 'veloute', titre: 'Velouté', temps: 25,
    base: [],
    groupes: [
      { ids: ['courgettes', 'carottes', 'poireaux', 'brocolis', 'champignons', 'epinards', 'pommes_de_terre', 'petits_pois', 'poivrons', 'tomates', 'aubergine', 'oignons'], min: 2, max: 3 },
      { ids: ['creme', 'lait_coco', 'chevre', 'fromage_rape', 'parmesan'], min: 0, max: 1 },
    ],
    etapes: (b, g) => [`Éplucher et couper ${g} en morceaux.`, 'Faire revenir 3 min, couvrir d\'eau (+ un cube de bouillon), cuire 15-20 min.', 'Mixer, ajouter la touche crémeuse s\'il y en a, assaisonner.'],
  },
  {
    id: 'wrap', titre: 'Wraps', temps: 10,
    base: [{ choix: ['tortillas'], q: 2 }],
    groupes: [{ ids: ['poulet', 'jambon', 'thon', 'saumon', 'haricots_rouges', 'oeufs', 'tofu', 'fromage_rape', 'mozzarella', 'feta', 'chevre', 'mais', 'poivrons', 'tomates', 'salade', 'avocat', 'oignons', 'champignons', 'concombre'], min: 2, max: 4 }],
    etapes: (b, g) => [`Préparer ${g} (cuire ce qui doit l'être, couper le reste).`, 'Garnir les tortillas, rouler.', 'Version chaude : refermer en quesadilla et dorer 2 min par face.'],
  },
  {
    id: 'tartines', titre: 'Tartines', temps: 10,
    base: [{ choix: ['pain'], q: 3 }],
    groupes: [{ ids: ['avocat', 'tomates', 'chevre', 'mozzarella', 'feta', 'fromage_rape', 'jambon', 'saumon', 'thon', 'oeufs', 'champignons', 'epinards', 'herbes'], min: 1, max: 3 }],
    etapes: (b, g) => ['Griller le pain.', `Garnir avec ${g}.`, 'Passer 5 min au four si fromage, sinon servir avec une salade.'],
  },
];
