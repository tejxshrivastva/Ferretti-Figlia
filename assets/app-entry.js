// The one script the page loads (see tools/build.mjs, which bundles it with three.js into assets/dist/).
// shop.js builds the catalog, the cards and the product pages; river.js is La Vetrina. The product viewer and the card dishes
// are separate chunks that load when they are needed.
import './shop/shop.js';
import './3d/vetrina/river.js';
