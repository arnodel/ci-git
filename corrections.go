package main

// Corrections to the sources. Fixing Wikidata or OpenStreetMap is better when possible.

// People who should not be on the map, and why, according to their Wikipedia articles.
var excluded = map[string]string{
	// Their remains were moved.
	"Q44481":   "moved to Saint-Julien-de-Mailloc in 1888", // Pierre-Simon de Laplace
	"Q170209":  "moved to Catania in 1876",                 // Vincenzo Bellini
	"Q206832":  "moved to the Panthéon in 1989",            // Gaspard Monge
	"Q278864":  "moved to Yerevan in 2000",                 // Andranik Ozanian
	"Q318067":  "moved to Chartres in 1881",                // Michel Chasles
	"Q75603":   "moved to Guatemala in 2026",               // Miguel Ángel Asturias
	"Q611927":  "moved to Florence in 1951",                // Carlo Rosselli
	"Q700018":  "moved to Budapest in 1968",                // Leó Frankel
	"Q314419":  "moved to Dorlisheim in 1955",              // Ettore Bugatti
	"Q1300641": "moved to Dorlisheim in 1955",              // Rembrandt Bugatti
	"Q120417":  "moved to the Panthéon in 1949",            // Victor Schoelcher
	"Q123485":  "moved to the ossuary in 1956",             // Charles Sturm

	// Their niche in the columbarium was emptied when the concession expired.
	"Q597230":  "niche emptied",         // Marcel Camus
	"Q559693":  "niche emptied in 2021", // Greg
	"Q2628355": "niche emptied",         // Victor Considerant
	"Q742018":  "niche emptied",         // Prosper-Olivier Lissagaray
	"Q3482965": "niche emptied",         // Sibyl Sanderson
	"Q960277":  "niche emptied",         // Octave Uzanne
	"Q381627":  "niche emptied",         // Lucien Gamblin

	// Wikidata records them as buried here, but they are not, or not in a grave of their own.
	"Q95068":   "cremated here, but the urn is in Guernsey",       // Olivia de Havilland
	"Q153172":  "cremated here, but the ashes went to the family", // Vangelis
	"Q314265":  "asked for the ashes to be scattered in Louviers", // Pierre Mendès France
	"Q267304":  "burial only recorded by Find a Grave",            // Giacomo Matteotti
	"Q2413117": "only has a memorial here",                        // Célestine Galli-Marié
	"Q122818":  "ended up in the ossuary",                         // Eugène-François Vidocq
}

// Graves whose record does not lead to a position, with where it comes from.
var positions = map[string]Position{
	// Tombs in Wikidata that are only linked to the person through Wikimedia Commons.
	"Q156268": {48.859703, 2.395651}, // Pierre Bourdieu: Q15163584
	"Q252357": {48.860875, 2.394642}, // Charles-François Daubigny: Q112311778
	"Q293985": {48.859928, 2.397263}, // Georges Moustaki: Q112334258
	"Q210962": {48.860457, 2.392994}, // André Grétry: Q112327222
	"Q316515": {48.861466, 2.388896}, // René Just Haüy: Q112327765
	"Q704417": {48.861466, 2.388896}, // Valentin Haüy: Q112327765
	"Q109875": {48.860403, 2.392912}, // François-Adrien Boieldieu: Q112309541
	"Q239838": {48.860603, 2.398147}, // Yvette Guilbert: Q112327379
	"Q521190": {48.859496, 2.395018}, // Isidore Geoffroy Saint-Hilaire: Q112340188
	"Q265665": {48.860559, 2.394281}, // Pierre Auguste Cot: Q112320583
	"Q276035": {48.863528, 2.395722}, // Virginia Oldoini, La Castiglione: Q112401471
	"Q471302": {48.860972, 2.393},    // Ernest Courtot de Cissey: Q112319171

	// Tombs in OpenStreetMap that only have the person's name, or a link that Wikidata has deprecated.
	"Q83808":   {48.85904, 2.396586},  // François-Joseph Lefebvre: node 2674662092
	"Q1398256": {48.862275, 2.393439}, // Michel Blanc: node 13019169104
	"Q551638":  {48.859377, 2.396074}, // Pierre-Joseph Redouté: node 12090617470
	"Q262106":  {48.860302, 2.390469}, // Marie-Anne Lenormand: node 13818209601
	"Q1343185": {48.859651, 2.389369}, // Alexandre Darracq: node 13820541801
	"Q201941":  {48.863276, 2.391314}, // Jean-Pierre Barillet-Deschamps: node 12090619070
}

// People in the columbarium whose niche Wikidata does not give, or not in the usual field. From their
// Wikipedia articles and https://fr.wikipedia.org/wiki/Liste_de_personnalités_au_columbarium_du_Père-Lachaise
var niches = map[string]string{
	"Q483512":   "6796",  // Isadora Duncan
	"Q157303":   "382",   // Georges Perec
	"Q213581":   "15994", // Anatole Litvak
	"Q15970956": "2894",  // Philippe Honoré
	"Q275011":   "24023", // Émile Cohl
	"Q553952":   "21058", // Wols
	"Q663862":   "6404",  // Georges Lefebvre
	"Q920421":   "22339", // Marcel Granet
	"Q708473":   "24193", // Isidore Isou
	"Q25318":    "723",   // Charles-Ange Laisant
	"Q729065":   "21145", // Jean-Luc Lagarce
	"Q965545":   "7971",  // Roger Apéry
	"Q337152":   "",      // René Féret: number unknown
	"Q1344113":  "11929", // Manuel Rosenthal
	"Q3087687":  "3971",  // Pierre Monatte
	"Q1893889":  "6964",  // Marcus Klingberg
	"Q725491":   "5540",  // Désiré-Magloire Bourneville
	"Q3270709":  "15686", // Léon Bary
	"Q5715746":  "14323", // Henri Villat
}

// Names to use instead of Wikidata's, which are sometimes wrong, or too long for the map.
var names = map[string]struct{ fr, en string }{
	"Q191305":  {"Gérard de Nerval", "Gérard de Nerval"},
	"Q483512":  {"Isadora Duncan", "Isadora Duncan"},
	"Q77177":   {"George Enescu", "George Enescu"},
	"Q70618":   {"Harry Kessler", "Harry Graf Kessler"},
	"Q82934":   {"Henri de Saint-Simon", "Henri de Saint-Simon"},
	"Q333843":  {"Paul Barras", "Paul Barras"},
	"Q333821":  {"Emmanuel de Grouchy", "Emmanuel de Grouchy"},
	"Q276035":  {"La Castiglione", "Countess of Castiglione"},
	"Q1391982": {"Robert Ross", "Robert Ross"},
	"Q2033868": {"Richard Wallace", "Richard Wallace"},
	"Q70326":   {"Beaumarchais", "Beaumarchais"},
	"Q4295":    {"Pierre Abélard", "Peter Abelard"},
	"Q1393800": {"Théo Sarapo", "Théo Sarapo"},
}

// Dates to use instead of Wikidata's, when it has several for the same event or a wrong one. Only the
// year is given when the day is disputed, so that no age is shown.
var birthDates = map[string]date{
	// Wikidata has several years.
	"Q51107":   {1858, 6, 25},  // Georges Courteline: birth register
	"Q503318":  {1801, 2, 1},   // Jean-Baptiste Boussingault: Léonore, BnF
	"Q862473":  {1945, 12, 21}, // Thierry Mugler: INSEE
	"Q766768":  {1813, 9, 13},  // Auguste Maquet: Léonore
	"Q1382222": {1807, 2, 2},   // Alexandre-Auguste Ledru-Rollin: Sycomore, BnF
	"Q443429":  {1893, 6, 28},  // Florence Henri: BnF
	"Q449880":  {1910, 11, 25}, // Alwin Nikolais: BnF
	"Q1122173": {1773, 11, 20}, // Nicolas Demidov: Wikipedia
	"Q7243837": {1862, 1, 11},  // Bojidar Karageorgevitch: Wikipedia
	"Q315017":  {1903, 2, 17},  // Sadegh Hedayat: BnF

	// Wikidata has another date.
	"Q508460":  {1857, 2, 10},  // Alice Heine: baptism and marriage records (her tomb says 1858)
	"Q736805":  {1773, 5, 18},  // Nicolas Isouard: Wikipedia; baptised in May 1773
	"Q2427436": {1829, 9, 17},  // Édouard Pailleron: birth record (1834 is the traditional year)
	"Q3569177": {1922, 10, 21}, // Willy Rizzo: INSEE (his website says 1928)
	"Q725491":  {1840, 10, 20}, // Désiré-Magloire Bourneville: birth record
	"Q2026063": {1918, 2, 9},   // Abbas Gharabaghi: INSEE

	// Disputed.
	"Q952599":  {year: 1863}, // Félia Litvinne: 1860 in other sources
	"Q455878":  {year: 1894}, // Elvire Popesco: 1896 according to INSEE
	"Q2033868": {year: 1818}, // Richard Wallace: 21 June or 26 July
}

var deathDates = map[string]date{
	"Q82934":  {1825, 5, 19}, // Henri de Saint-Simon: BnF
	"Q551638": {1840, 6, 19}, // Pierre-Joseph Redouté: Wikipedia
	"Q203990": {1884, 4, 22}, // Marie Taglioni: Marseille archives
}

// People whose year of birth is approximate.
var bornCirca = map[string]bool{
	"Q4295":   true, // Pierre Abélard
	"Q5656":   true, // Héloïse
	"Q263997": true, // Ewelina Hańska
}
