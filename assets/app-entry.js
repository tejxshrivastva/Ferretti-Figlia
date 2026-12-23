// The one script the page loads (see tools/build.mjs, which bundles it with three.js into assets/dist/).
// shop.js builds the catalog, the cards and the product pages; river.js is La Vetrina. The product viewer and the card dishes
// are separate chunks that load when they are needed.
import './shop/shop.js';
// La Vetrina and the hero cupcake (and three.js with them) are fetched once the page has loaded and the browser is idle
{ const go = () => (window.requestIdleCallback ? requestIdleCallback(() => { import('./3d/vetrina/river.js'); import('./3d/vetrina/hero-cupcake.js'); import('./3d/vetrina/footer-tape-item.js'); }, { timeout: 1500 }) : setTimeout(() => { import('./3d/vetrina/river.js'); import('./3d/vetrina/hero-cupcake.js'); import('./3d/vetrina/footer-tape-item.js'); }, 300));
  document.readyState === 'complete' ? go() : addEventListener('load', go, { once: true }); }
