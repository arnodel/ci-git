// Ready-made walks, edited by hand. The app works out the best order of the stops. The length, in
// kilometres, is that of the walk from the main entrance: a test tells when it has to change.
export const walks = [
    {
        id: 'essentials',
        name: { fr: 'Les incontournables', en: 'The essentials' },
        about: { fr: 'Oscar Wilde, Jim Morrison, Édith Piaf, Chopin…', en: 'Oscar Wilde, Jim Morrison, Édith Piaf, Chopin…' },
        length: 2.3,
        stops: ['Q30875', 'Q44301', 'Q1631', 'Q1268', 'Q687', 'Q7199', 'Q4605', 'Q9711'],
    },
    {
        id: 'curious',
        name: { fr: 'Curieux et inventeurs', en: 'Inventors and wonders' },
        about: { fr: 'Avec des enfants\u00a0: hiéroglyphes, fantômes et patates', en: 'With children: hieroglyphs, ghosts and potatoes' },
        length: 1.6,
        stops: ['Q260', 'Q289163', 'Q360312', 'Q361305', 'Q171969', 'Q157191', 'Q152272', 'Q687', 'Q49496', 'Q44301'],
    },
    {
        id: 'music',
        name: { fr: 'En musique', en: 'Music' },
        about: { fr: 'De Chopin à Bashung, en passant par Piaf', en: 'From Chopin to Jim Morrison, by way of Piaf' },
        length: 2.1,
        stops: ['Q1268', 'Q20721', 'Q317155', 'Q191408', 'Q56158', 'Q44301', 'Q380045', 'Q160433', 'Q1631', 'Q318060'],
    },
    {
        id: 'writers',
        name: { fr: 'Écrivains et poètes', en: 'Writers and poets' },
        about: { fr: 'Molière, Balzac, Colette, Proust, Apollinaire…', en: 'Oscar Wilde, Balzac, Colette, Proust, Molière…' },
        length: 1.8,
        stops: ['Q687', 'Q49496', 'Q9711', 'Q191305', 'Q179680', 'Q218679', 'Q7199', 'Q133855', 'Q152176', 'Q30875'],
    },
    {
        id: 'women',
        name: { fr: 'Femmes remarquables', en: 'Remarkable women' },
        about: { fr: 'Sarah Bernhardt, Colette, Sophie Germain, Gerda Taro…', en: 'Sarah Bernhardt, Colette, Sophie Germain, Gerda Taro…' },
        length: 2.4,
        stops: [
            'Q4605', 'Q218679', 'Q7103', 'Q77347', 'Q241732', 'Q1631', 'Q483512',
            'Q180505', 'Q106126', 'Q235641', 'Q239432', 'Q233088', 'Q188385',
        ],
    },
    {
        id: 'painters',
        name: { fr: 'Peintres', en: 'Painters' },
        about: { fr: 'Delacroix, Géricault, Seurat, Modigliani…', en: 'Delacroix, Géricault, Seurat, Modigliani…' },
        length: 2.5,
        stops: ['Q33477', 'Q184212', 'Q34013', 'Q120993', 'Q83155', 'Q23380', 'Q187506', 'Q148475', 'Q295144', 'Q134741'],
    },
];

// Why to stop there, in one short line: what the person did, or what to look for at the grave.
export const reasons = {
    // Curieux et inventeurs
    Q260: { fr: 'A déchiffré les hiéroglyphes. Un obélisque marque sa tombe.', en: 'Deciphered the hieroglyphs. An obelisk marks the grave.' },
    Q289163: { fr: 'Ses spectacles de fantômes terrifiaient Paris\u00a0: cherchez les squelettes sculptés.', en: 'Terrified Paris with ghost shows: look for the carved skeletons.' },
    Q360312: { fr: 'A fait aimer la pomme de terre aux Français. On en dépose sur sa tombe.', en: 'Made the French love potatoes. People still leave some on the grave.' },
    Q361305: { fr: 'Inventeur du télégraphe à bras\u00a0: il y en a un en haut des rochers.', en: 'Invented the semaphore telegraph: there is one on top of the rocks.' },
    Q171969: { fr: 'L\'un des fondateurs de la paléontologie, l\'étude des fossiles.', en: 'One of the founders of palaeontology, the study of fossils.' },
    Q157191: { fr: 'Le mime Marceau\u00a0: toute une vie de spectacle sans dire un mot.', en: 'The mime Marceau: a lifetime on stage without saying a word.' },
    Q152272: { fr: 'Magicien devenu cinéaste, il a envoyé une fusée dans l\'œil de la Lune.', en: 'A magician turned film-maker, who sent a rocket into the eye of the Moon.' },
    Q49496: { fr: '«\u00a0La Cigale et la Fourmi\u00a0», c\'est lui. Mais sont-ce bien ses os\u00a0? On en doute.', en: 'Wrote “The Grasshopper and the Ant”. But are the bones really his? It is doubtful.' },
    // Les incontournables
    Q30875: { fr: 'Un grand être ailé veille sur lui, derrière une vitre anti-baisers.', en: 'Guarded by a great winged figure, behind glass that keeps the kisses off.' },
    Q44301: { fr: 'La voix des Doors, mort à Paris à 27 ans.', en: 'The voice of the Doors, who died in Paris at 27.' },
    Q1631: { fr: '«\u00a0La Vie en rose\u00a0», «\u00a0Non, je ne regrette rien\u00a0»…', en: '“La Vie en rose”, “Non, je ne regrette rien”…' },
    Q1268: { fr: 'Il repose ici, mais son cœur est à Varsovie.', en: 'He lies here, but his heart is in Warsaw.' },
    Q687: { fr: 'Transféré ici en 1817, pour attirer du monde dans ce nouveau cimetière.', en: 'Moved here in 1817, to draw people to the new cemetery.' },
    Q7199: { fr: '«\u00a0À la recherche du temps perdu\u00a0»\u00a0: sept tomes, et une madeleine.', en: '“In Search of Lost Time”: seven volumes, and one madeleine.' },
    Q4605: { fr: 'La plus grande star du théâtre de son temps.', en: 'The greatest stage star of her time.' },
    Q9711: { fr: 'C\'est d\'ici que son héros Rastignac défie Paris\u00a0: «\u00a0À nous deux maintenant\u00a0!\u00a0»', en: 'His hero Rastignac challenges Paris from this very cemetery, in “Old Goriot”.' },
    // En musique
    Q20721: { fr: 'Beethoven le tenait pour le plus grand compositeur de son époque.', en: 'Beethoven thought him the greatest living composer.' },
    Q317155: { fr: 'Un géant du piano jazz, à quelques pas de Chopin.', en: 'A giant of jazz piano, a few steps away from Chopin.' },
    Q191408: { fr: 'Mélodies, ballets, et l\'opéra «\u00a0Dialogues des carmélites\u00a0».', en: 'Songs, ballets, and the opera “Dialogues of the Carmelites”.' },
    Q56158: { fr: 'Mort à 36 ans, trois mois après la première de «\u00a0Carmen\u00a0».', en: 'Died at 36, three months after the first night of “Carmen”.' },
    Q380045: { fr: '«\u00a0La nuit je mens\u00a0», «\u00a0Osez Joséphine\u00a0»…', en: 'A great of French rock: “La nuit je mens”, “Osez Joséphine”…' },
    Q160433: { fr: '«\u00a0Monsieur 100\u00a0000 volts\u00a0»\u00a0: «\u00a0Et maintenant\u00a0», «\u00a0Nathalie\u00a0»…', en: '“Monsieur 100,000 Volts”: “Et maintenant”, “Nathalie”…' },
    Q318060: { fr: '«\u00a0Une chanson douce\u00a0», «\u00a0Jardin d\'hiver\u00a0»… et un rire célèbre.', en: '“Une chanson douce”, “Jardin d\'hiver”… and a famous laugh.' },
    // Écrivains et poètes
    Q191305: { fr: 'Un poète du rêve, auteur des «\u00a0Filles du feu\u00a0».', en: 'A poet of dreams, who wrote “The Daughters of Fire”.' },
    Q179680: { fr: 'Il voulait un saule près de sa tombe. Ses amis l\'ont planté.', en: 'Asked for a willow by the grave, in a poem. It was planted.' },
    Q218679: { fr: '«\u00a0Claudine\u00a0», «\u00a0Chéri\u00a0», «\u00a0Gigi\u00a0»… et des chats.', en: '“Claudine”, “Chéri”, “Gigi”… and cats.' },
    Q133855: { fr: '«\u00a0Sous le pont Mirabeau coule la Seine\u00a0»…', en: 'Wrote “Le Pont Mirabeau”, and poems in the shape of pictures.' },
    Q152176: { fr: '«\u00a0J\'écris ton nom\u00a0»\u00a0: le poème «\u00a0Liberté\u00a0», c\'est lui.', en: 'Wrote “Liberté”, the poem of the French Resistance.' },
    // Femmes remarquables
    Q7103: { fr: 'Mathématicienne, elle écrivait aux savants sous un nom d\'homme.', en: 'A mathematician who wrote to other scholars under a man\'s name.' },
    Q77347: { fr: 'Photographe, morte à 26 ans en couvrant la guerre d\'Espagne.', en: 'A photographer, killed at 26 while covering the Spanish Civil War.' },
    Q241732: { fr: 'Peintre d\'animaux, elle avait un permis de la police pour porter le pantalon.', en: 'A painter of animals, with a police permit to wear trousers.' },
    Q483512: { fr: 'Une pionnière de la danse moderne, qui dansait pieds nus.', en: 'A pioneer of modern dance, who danced barefoot.' },
    Q180505: { fr: 'Elle dansait avec des voiles et des jeux de lumière.', en: 'Danced with swirling silk and coloured light.' },
    Q106126: { fr: '«\u00a0Casque d\'or\u00a0», et un Oscar de la meilleure actrice.', en: 'Won the Academy Award for best actress.' },
    Q235641: { fr: 'Plus de trente films, et une grande famille de cinéma.', en: 'More than thirty films, and a great family of cinema.' },
    Q239432: { fr: 'La danseuse du Moulin-Rouge que peignait Toulouse-Lautrec.', en: 'The Moulin Rouge dancer painted by Toulouse-Lautrec.' },
    Q233088: { fr: 'Peintre de l\'avant-garde parisienne, amie des cubistes.', en: 'A painter of the Paris avant-garde, close to the Cubists.' },
    Q188385: { fr: 'Son salon parisien recevait Picasso, Matisse et Hemingway.', en: 'Picasso, Matisse and Hemingway came to her Paris salon.' },
    // Peintres
    Q33477: { fr: '«\u00a0La Liberté guidant le peuple\u00a0».', en: '“Liberty Leading the People”.' },
    Q184212: { fr: 'Cherchez son «\u00a0Radeau de la Méduse\u00a0», en bas-relief.', en: 'Look for his “Raft of the Medusa”, in low relief.' },
    Q34013: { fr: 'Des milliers de petits points\u00a0: l\'inventeur du pointillisme.', en: 'Thousands of tiny dots: the inventor of pointillism.' },
    Q120993: { fr: 'Visages allongés, longs cous. Jeanne Hébuterne repose avec lui.', en: 'Long faces, long necks. Jeanne Hébuterne lies with him.' },
    Q83155: { fr: 'Le peintre du sacre de Napoléon. Seul son cœur serait ici.', en: 'Painted Napoleon\'s coronation. Only his heart is said to be here.' },
    Q23380: { fr: '«\u00a0La Grande Odalisque\u00a0»… et un violon.', en: '“La Grande Odalisque”… and a violin.' },
    Q187506: { fr: 'Ses caricatures du roi l\'ont mené en prison.', en: 'Went to prison for caricatures of the king.' },
    Q148475: { fr: 'Le grand maître des paysages, avant les impressionnistes.', en: 'The great landscape painter, before the Impressionists.' },
    Q295144: { fr: '«\u00a0Les Raboteurs de parquet\u00a0», et l\'ami qui aidait les impressionnistes.', en: '“The Floor Scrapers”, and the friend who supported the Impressionists.' },
    Q134741: { fr: 'Le seul à avoir participé aux huit expositions impressionnistes.', en: 'The only one to take part in all eight Impressionist exhibitions.' },
};
