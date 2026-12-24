// La Vetrina: the 24 dishes shown on the 3D plate.
// cartId matches the existing catalog id where the same item is already sold,
// so the catalog card and La Vetrina share one cart line and one price.
// size = largest dimension of the food on the plate, in plate units (plate = 1.9).

// The 3d/ folder, whatever the page is called or wherever the scripts end up (the scripts are bundled into assets/dist).
export const BASE3D = new URL('assets/3d/', document.baseURI).href;

// The page's screen scale (--u in the stylesheet): 1 on laptops and phones, more on big screens and TVs. For the few pixel sizes that live in scripts.
export const scaleU = () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--u')) || 1;

export const CATS = [
  { key: 'torte', label: 'Torte', en: 'Cakes' },
  { key: 'pasticceria', label: 'Pasticceria', en: 'Pastries' },
  { key: 'speciali', label: 'Speciali', en: 'Signatures' },
  { key: 'cucina', label: 'Cucina', en: 'Bread & Kitchen' }
];

const M = (folder, file) => folder + '/model/' + file + '.glb';

export const DISHES = [
  // ---------- Pasticceria ----------
  {
    cat: 'pasticceria', name: 'Cornetto Dorato', dish: 'Cornetto Classico',
    desc: 'Laminated over three days with cultured butter and brushed with vanilla syrup the moment it leaves the oven. Softer and sweeter than its French cousin, the way Milan eats it standing at the bar.',
    origin: 'Milano, Lombardia', serve: 'Per piece · 240 kcal', contains: 'Gluten, dairy, egg',
    price: 5.5, unit: 'each', cartId: 'p-cornetto', cartName: 'Cornetto',
    model: M('01-cornetto-dorato', 'cornetto-dorato'), size: 1.12, rot: [Math.PI / 2, 0, 0]
  },
  {
    cat: 'pasticceria', name: 'Conchiglia di Napoli', dish: 'Sfogliatella Riccia',
    desc: 'A hundred paper-thin leaves of dough, curled into a shell and filled with semolina, ricotta and candied orange. Best within the hour, while the layers still shatter.',
    origin: 'Napoli, Campania', serve: 'Per piece · 300 kcal', contains: 'Gluten, dairy, egg',
    price: 6.5, unit: 'each', cartId: 'p-sfogliatella', cartName: 'Sfogliatella',
    model: M('18-sfogliatella-riccia', 'sfogliatella-riccia'), size: 0.9
  },
  {
    cat: 'pasticceria', name: 'Il Gattopardo', dish: 'Cannolo Siciliano',
    desc: 'A blistered Marsala shell, filled only when you order so it never softens: sweet sheep’s-milk ricotta, dark chocolate and candied peel. Named for the Prince of Salina, who would have approved.',
    origin: 'Palermo, Sicilia', serve: 'Per piece · 290 kcal', contains: 'Gluten, dairy, egg',
    tag: 'Filled to order',
    price: 6.5, unit: 'each', cartId: 'p-cannolo', cartName: 'Cannolo Siciliano',
    model: M('03-il-gattopardo', 'il-gattopardo'), size: 1.12
  },
  {
    cat: 'pasticceria', name: 'Nuvola alla Crema', dish: 'Bombolone',
    desc: 'Brioche dough proved overnight, fried golden, rolled in caster sugar and filled with warm vanilla-bean crema pasticcera. Tuscan beach food, made for Lygon Street.',
    origin: 'Versilia, Toscana', serve: 'Per piece · 320 kcal', contains: 'Gluten, dairy, egg',
    price: 6, unit: 'each', cartId: 'p-bombolone', cartName: 'Bombolone',
    model: M('04-nuvola-alla-crema', 'nuvola-alla-crema'), size: 0.82
  },
  {
    cat: 'pasticceria', name: 'Festa di San Giuseppe', dish: 'Zeppola di San Giuseppe',
    desc: 'Baked choux piped into a crown, filled with crema pasticcera and finished with a single amarena cherry in syrup. Made for the Feast of St Joseph each March, Italy’s Father’s Day.',
    origin: 'Napoli, Campania', serve: 'Per piece · 330 kcal', contains: 'Gluten, dairy, egg',
    tag: 'Seasonal',
    price: 7.5, unit: 'each', cartId: 's-zeppole', cartName: 'Zeppole di San Giuseppe',
    model: M('24-zeppola-di-san-giuseppe', 'zeppola-di-san-giuseppe'), size: 0.84
  },
  {
    cat: 'pasticceria', name: 'Il Re di Napoli', dish: 'Babà al Rum',
    desc: 'Yeasted sponge baked in a tall mould, soaked to the centre in dark rum syrup and glazed with apricot. In Naples they say a good babà should weep when you press it.',
    origin: 'Napoli, Campania', serve: 'Per piece · 360 kcal', contains: 'Gluten, dairy, egg, alcohol',
    price: 9, unit: 'each', cartId: 't-baba', cartName: 'Babà al Rum',
    model: M('23-baba-al-rum', 'baba-al-rum'), size: 0.78
  },

  // ---------- Torte ----------
  {
    cat: 'torte', name: 'Tiramisù del Risveglio', dish: 'Tiramisù',
    desc: 'Savoiardi dipped in our house espresso, layered with mascarpone whipped with free-range yolks and finished under a drift of dark cocoa. Built the night before so it has time to set.',
    origin: 'Treviso, Veneto', serve: 'Per slice · 410 kcal', contains: 'Gluten, dairy, egg',
    tag: 'Most ordered',
    price: 9.5, unit: 'slice', cartId: 'c-tiramisu', cartName: 'Tiramisù',
    model: M('05-tiramisu-risveglio', 'tiramisu-risveglio'), size: 0.92
  },
  {
    cat: 'torte', name: 'Velluto di New York', dish: 'New York Cheesecake',
    desc: 'Dense, slow-baked cream-cheese custard on a buttered biscuit base, left to cool in the oven overnight so it never cracks. Plain, tall and very serious.',
    origin: 'Brooklyn, by way of Carlton', serve: 'Per slice · 450 kcal', contains: 'Gluten, dairy, egg',
    price: 11.5, unit: 'slice', cartId: 't-velluto-ny', cartName: 'New York Cheesecake',
    model: M('15-new-york-cheesecake', 'new-york-cheesecake'), size: 1.02
  },
  {
    cat: 'torte', name: 'Velluto di Fragola', dish: 'Strawberry Cheesecake',
    desc: 'Our New York cheesecake, crowned with Yarra Valley strawberries and a glossy compote cooked down with a few drops of aged balsamic.',
    origin: 'Yarra Valley, Victoria', serve: 'Per slice · 470 kcal', contains: 'Gluten, dairy, egg',
    price: 12.5, unit: 'slice', cartId: 't-velluto-fragola', cartName: 'Strawberry Cheesecake',
    model: M('06-velluto-di-new-york', 'velluto-di-new-york'), size: 1.02
  },
  {
    cat: 'torte', name: 'Velluto ai Mirtilli', dish: 'Blueberry Cheesecake',
    desc: 'The same slow-baked cheesecake, finished with whole Tasmanian blueberries and a dark, jammy compote lifted with lemon zest.',
    origin: 'Tasmania', serve: 'Per slice · 460 kcal', contains: 'Gluten, dairy, egg',
    price: 12.5, unit: 'slice', cartId: 't-velluto-mirtilli', cartName: 'Blueberry Cheesecake',
    model: M('16-blueberry-cheesecake', 'blueberry-cheesecake'), size: 1.02
  },
  {
    cat: 'torte', name: 'Velluto allo Speculoos', dish: 'Speculoos Caramel Cheesecake',
    desc: 'A spiced speculoos biscuit crust under vanilla cheesecake, finished with slow-cooked caramel, crushed biscuit and one whole biscuit on top. The one the kitchen keeps “testing”.',
    origin: 'Carlton, Melbourne', serve: 'Per slice · 520 kcal', contains: 'Gluten, dairy, egg, soy',
    price: 12.5, unit: 'slice', cartId: 't-velluto-speculoos', cartName: 'Speculoos Cheesecake',
    model: M('17-biscoff-cheesecake', 'biscoff-cheesecake'), size: 1.02
  },
  {
    cat: 'torte', name: 'Notte di Cioccolato', dish: 'Torta al Cioccolato Fondente',
    desc: 'Three layers of dark cocoa sponge and 70% ganache, poured warm so it sets to a mirror. Rich enough that we cut it thin, and nobody has ever complained.',
    origin: 'Torino, Piemonte', serve: 'Per slice · 540 kcal', contains: 'Gluten, dairy, egg',
    price: 12, unit: 'slice', cartId: 't-cioccolato', cartName: 'Torta al Cioccolato',
    model: M('09-notte-di-cioccolato', 'notte-di-cioccolato'), size: 1.0
  },
  {
    cat: 'torte', name: 'Domenica a Firenze', dish: 'Torta della Nonna',
    desc: 'Two sheets of lemon shortcrust around a thick vanilla custard, scattered with pine nuts and icing sugar. Dario’s mother’s Sunday recipe, unchanged since Florence.',
    origin: 'Firenze, Toscana', serve: 'Per slice · 380 kcal', contains: 'Gluten, dairy, egg, pine nuts',
    price: 9, unit: 'slice', cartId: 'c-nonna', cartName: 'Torta della Nonna',
    model: M('27-torta-della-nonna', 'torta-della-nonna'), size: 1.0
  },
  {
    cat: 'torte', name: 'Limone d’Amalfi', dish: 'Crostatina al Limone',
    desc: 'A crisp sablé shell filled with a sharp lemon curd, set just enough to hold its shine. Bright, glossy, and usually gone by noon.',
    origin: 'Amalfi, Campania', serve: 'Per tart · 340 kcal', contains: 'Gluten, dairy, egg',
    price: 9.5, unit: 'each', cartId: 't-limone', cartName: 'Crostatina al Limone',
    model: M('08-limone-damalfi', 'limone-damalfi'), size: 0.88
  },

  // ---------- Speciali ----------
  {
    cat: 'speciali', name: 'Delizia di Sorrento', dish: 'Delizia al Limone',
    desc: 'A small dome of sponge soaked in limoncello syrup, filled and coated in silky lemon cream. Born on the Sorrento coast in 1978, and still the best reason to go back.',
    origin: 'Sorrento, Campania', serve: 'Per piece · 320 kcal', contains: 'Gluten, dairy, egg, alcohol',
    price: 9.5, unit: 'each', cartId: 't-delizia', cartName: 'Delizia al Limone',
    model: M('20-delizia-al-limone', 'delizia-al-limone'), size: 0.74
  },
  {
    cat: 'speciali', name: 'Gioiello di Palermo', dish: 'Cassatina Siciliana',
    desc: 'Sponge and sweetened ricotta under pistachio-green marzipan and a white fondant glaze, crowned with candied orange and a cherry. Baroque on purpose.',
    origin: 'Palermo, Sicilia', serve: 'Per piece · 410 kcal', contains: 'Gluten, dairy, egg, almond',
    price: 11, unit: 'each', cartId: 't-cassata', cartName: 'Cassatina Siciliana',
    model: M('21-cassata-siciliana', 'cassata-siciliana'), size: 0.84
  },
  {
    cat: 'speciali', name: 'Tartufo di Pizzo', dish: 'Tartufo Gelato',
    desc: 'Hazelnut and dark-chocolate gelato shaped by hand around a molten fudge centre, then rolled in cocoa. The Calabrian original, kept frozen until the moment it is plated.',
    origin: 'Pizzo, Calabria', serve: 'Per piece · 380 kcal', contains: 'Dairy, egg, hazelnut',
    price: 10.5, unit: 'each', cartId: 't-tartufo', cartName: 'Tartufo di Pizzo',
    model: M('22-tartufo', 'tartufo'), size: 0.74
  },
  {
    cat: 'speciali', name: 'Stella di Verona', dish: 'Pandoro',
    desc: 'Eight-pointed and impossibly tall: a butter-rich dough proved for two days, then dusted with vanilla sugar at the table. Christmas only, so order by the 20th of December.',
    origin: 'Verona, Veneto', serve: 'Whole, 750 g · 410 kcal per 100 g', contains: 'Gluten, dairy, egg',
    tag: 'Seasonal',
    price: 40, unit: '750g', cartId: 's-pandoro', cartName: 'Pandoro',
    model: M('26-pandoro', 'pandoro'), size: 1.2
  },

  // ---------- Forno & Cucina ----------
  {
    cat: 'cucina', name: 'Pane del Cuore', dish: 'Pane di Casa',
    desc: 'Our everyday sourdough: thirty hours of slow fermentation from the starter Dario carried from Puglia in 1996. A deep, blistered crust and an open, glossy crumb.',
    origin: 'Altamura, Puglia', serve: 'Per loaf, 900 g · 120 kcal per slice', contains: 'Gluten',
    price: 9, unit: 'loaf', cartId: 'b-panecasa', cartName: 'Pane di Casa',
    model: M('12-pane-del-cuore', 'pane-del-cuore'), size: 1.18, sink: 0.03
  },
  {
    cat: 'cucina', name: 'Focaccia dell’Alba', dish: 'Focaccia Genovese',
    desc: 'Dimpled by hand at five each morning, soaked in extra-virgin olive oil and finished with fresh rosemary and Murray River salt flakes.',
    origin: 'Genova, Liguria', serve: 'Per slab · 180 kcal per 100 g', contains: 'Gluten',
    price: 8, unit: 'slab', cartId: 'b-focaccia', cartName: 'Focaccia Genovese',
    model: M('11-focaccia-dellalba', 'focaccia-dellalba'), size: 0.98
  },
  {
    cat: 'cucina', name: 'Sole di Catania', dish: 'Arancino al Ragù',
    desc: 'Saffron risotto wrapped around slow-cooked beef ragù, peas and caciocavallo, shaped into a Catanese cone and fried to a deep gold.',
    origin: 'Catania, Sicilia', serve: 'Per piece · 390 kcal', contains: 'Gluten, dairy, egg',
    price: 8.5, unit: 'each', cartId: 't-arancino', cartName: 'Arancino al Ragù',
    model: M('19-arancino', 'arancino'), size: 0.9
  },
  {
    cat: 'cucina', name: 'Il Panino di Capri', dish: 'Panino Caprese',
    desc: 'Our wood-fired ciabatta, split while warm and layered with fior di latte, vine-ripened tomatoes, torn basil and a thread of Sicilian olive oil.',
    origin: 'Capri, Campania', serve: 'Per panino · 520 kcal', contains: 'Gluten, dairy',
    price: 17, unit: 'each', cartId: 't-panino', cartName: 'Panino Caprese',
    model: M('25-panino-caprese', 'panino-caprese'), size: 1.3
  },
  {
    cat: 'cucina', name: 'Domenica a Napoli', dish: 'Spaghetti al Pomodoro',
    desc: 'Bronze-cut spaghetti in a San Marzano tomato sauce cooked low for three hours with garlic, basil and olive oil. Served at the Brunswick East café from noon.',
    origin: 'Napoli, Campania', serve: 'Per plate · 560 kcal', contains: 'Gluten',
    tag: 'Café · from noon',
    price: 26, unit: 'plate', cartId: 't-spaghetti', cartName: 'Spaghetti al Pomodoro',
    model: M('13-spaghetti-pomodoro', 'spaghetti-pomodoro'), size: 1.0
  },
  {
    cat: 'cucina', name: 'Lasagna della Casa', dish: 'Lasagne al Forno',
    desc: 'Eight layers of egg pasta rolled in-house, beef and pork ragù, béchamel and Parmigiano Reggiano, baked until the edges catch. At the café, or as a family tray to order.',
    origin: 'Bologna, Emilia-Romagna', serve: 'Per portion · 690 kcal', contains: 'Gluten, dairy, egg',
    tag: 'Café · from noon',
    price: 28, unit: 'portion', cartId: 't-lasagne', cartName: 'Lasagne al Forno',
    model: M('14-lasagna', 'lasagna'), size: 0.95
  }
];

export const FEATURED = 0; // opens on Cornetto Dorato
