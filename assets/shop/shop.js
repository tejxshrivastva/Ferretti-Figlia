// Shop: the four counters, the 24 product cards, the product pages and the shared cart.
// One source of truth for the dishes: assets/3d/vetrina/vetrina-data.js (also used by La Vetrina).
//
// Product pages are routes inside this page: #/product/<slug>. Home sections are hidden while
// a product page is open (html.is-pdp), so the cart, the footer and the back button all just work.
import { CATS, DISHES, BASE3D } from '../3d/vetrina/vetrina-data.js';

/* ---------------------------------------------------------------------------
   PRODUCT IMAGES: leave a slug out and its card keeps an empty container.
   Drop a picture in assets/products/ and add a line, for example:
     'cornetto-dorato': 'assets/products/cornetto-dorato.jpg',
--------------------------------------------------------------------------- */
const PRODUCT_IMAGES = {
};

const NOTES = {
  pasticceria: 'Laminated, filled and fried through the morning.',
  torte: 'Cakes by the slice, or whole to order.',
  speciali: 'Signature pieces and seasonal bakes.',
  cucina: 'Bread, focaccia and the café kitchen.'
};
const UNIT = { each: 'each', slice: 'slice', loaf: 'loaf', slab: 'slab', plate: 'plate', portion: 'portion', '750g': '750 g' };

const money = n => '$' + (Number.isInteger(n) ? n : n.toFixed(2));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pad = n => String(n).padStart(2, '0');
const slugify = s => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

DISHES.forEach((d, i) => { d.slug = slugify(d.name); d.i = i; });
const BY_SLUG = {};
DISHES.forEach(d => { BY_SLUG[d.slug] = d; });

// Markings on some dishes: gold badges for the favourites, a sale price (the old price struck through), and a few "new" / "limited" notes.
// kind: gold = solid gold seal, line = gold outline, sale = white seal with the old price shown, new = white outline.
const MARKS = {
  'Cornetto Dorato':        { kind: 'gold', text: 'Highly ordered' },
  'Tiramisù del Risveglio': { kind: 'gold', text: 'Highly ordered' },
  'Velluto di New York':    { kind: 'gold', text: 'Bestseller' },
  'Notte di Cioccolato':    { kind: 'gold', text: 'Highly ordered' },
  'Limone d’Amalfi':        { kind: 'gold', text: 'Chef’s pick' },
  'Nuvola alla Crema':      { kind: 'sale', text: 'Sale', price: 4.5 },
  'Focaccia dell’Alba':     { kind: 'sale', text: 'Sale', price: 6.5 },
  'Domenica a Firenze':     { kind: 'sale', text: 'Sale', price: 7.5 },
  'Conchiglia di Napoli':   { kind: 'new',  text: 'New' },
  'Tartufo di Pizzo':       { kind: 'new',  text: 'New' },
  'Il Re di Napoli':        { kind: 'line', text: 'Selling fast' },
  'Delizia di Sorrento':    { kind: 'line', text: 'Limited batch' }
};
DISHES.forEach(d => {
  const m = MARKS[d.name]; if (!m) return;
  d.mark = m;
  if (m.kind === 'gold') d.tag = '';                       // the gold seal replaces the older "Most ordered" tag
  if (m.kind === 'sale') { d.was = d.price; d.price = m.price; }   // the cart and WhatsApp message use the sale price too
});
const markHTML = d => d.mark ? '<span class="prod-mark mk-' + d.mark.kind + '">' + (d.mark.kind === 'gold' ? '<i aria-hidden="true">★</i>' : '') + esc(d.mark.text) + '</span>' : '';
const priceHTML = d => (d.was ? '<s class="was">' + money(d.was) + '</s>' : '') + money(d.price);
const N = DISHES.length;

/* ---------------- Cart (shared with La Vetrina) ---------------- */
const BY_ID = {};
DISHES.forEach(d => { BY_ID[d.cartId] = { id: d.cartId, name: d.cartName, price: d.price, unit: d.unit }; });
const cart = {};
let cartOpen = false;

window.FF = {
  register(items) { items.forEach(it => { if (!BY_ID[it.id]) BY_ID[it.id] = it; }); },
  qty(id) { return cart[id] || 0; }
};

function controlHTML(id, style) {
  const qty = cart[id] || 0;
  if (style === 'pdp') {
    return qty
      ? '<span class="pdp-step"><button type="button" data-dec="' + id + '" aria-label="Remove one">−</button><span>' + qty + ' in your order</span><button type="button" data-inc="' + id + '" aria-label="Add one">+</button></span>'
      : '<button type="button" class="pdp-add" data-add="' + id + '">Add to order</button>';
  }
  return qty
    ? '<span class="stepper"><button type="button" data-dec="' + id + '" aria-label="Remove one">−</button><span>' + qty + '</span><button type="button" data-inc="' + id + '" aria-label="Add one">+</button></span>'
    : '<button type="button" class="btn-add" data-add="' + id + '">Add +</button>';
}
function renderControls() {
  document.querySelectorAll('[data-ctl]').forEach(el => { el.innerHTML = controlHTML(el.dataset.ctl, el.dataset.style); });
}

document.addEventListener('click', e => {
  const t = e.target.closest('[data-add],[data-inc],[data-dec],[data-cart-toggle]');
  if (!t) return;
  if (t.hasAttribute('data-cart-toggle')) { cartOpen = !cartOpen; updateCart(); return; }
  const id = t.getAttribute('data-add') || t.getAttribute('data-inc') || t.getAttribute('data-dec');
  if (!id || !BY_ID[id]) return;
  if (t.hasAttribute('data-dec')) {
    const n = (cart[id] || 0) - 1;
    if (n <= 0) { delete cart[id]; if (!Object.keys(cart).length) cartOpen = false; } else cart[id] = n;
  } else {
    cart[id] = (cart[id] || 0) + 1;
  }
  renderControls();
  updateCart();
});

const dock = document.querySelector('[data-cart-dock]');
const listWrap = document.querySelector('[data-cart-list]');
const linesEl = document.querySelector('[data-cart-lines]');
function updateCart() {
  const ids = Object.keys(cart);
  let count = 0, total = 0;
  ids.forEach(id => { count += cart[id]; total += BY_ID[id].price * cart[id]; });
  dock.hidden = count === 0;
  document.querySelector('[data-cart-count]').textContent = count + (count === 1 ? ' item' : ' items');
  document.querySelector('[data-cart-total]').textContent = money(total);
  const hc = document.querySelector('[data-ff-count]');
  if (hc) { hc.textContent = count; hc.hidden = count === 0; }
  listWrap.hidden = !(cartOpen && count > 0);
  if (!listWrap.hidden) {
    linesEl.innerHTML = ids.map(id => {
      const it = BY_ID[id], qty = cart[id];
      return '<div class="cart-line"><div class="info"><p class="n">' + esc(it.name) + '</p>' +
        '<p class="s">' + money(it.price) + '/' + esc(it.unit) + ' · ' + money(it.price * qty) + '</p></div>' +
        '<span class="stepper"><button type="button" data-dec="' + id + '">−</button><span>' + qty + '</span><button type="button" data-inc="' + id + '">+</button></span></div>';
    }).join('');
  }
  let msg = 'Ciao Ferretti & Figlia! I’d like to order:%0A';
  ids.forEach(id => { const it = BY_ID[id]; msg += '%0A• ' + cart[id] + ' × ' + it.name + ' (' + money(it.price * cart[id]) + ')'; });
  msg += '%0A%0ATotal: ' + money(total) + '%0A%0AName:%0APickup location:%0APickup time:';
  document.querySelector('[data-cart-wa]').href = 'https://wa.me/919575270453?text=' + msg;
  document.dispatchEvent(new CustomEvent('ff:cart'));
}

/* ---------------- Catalog: four counters, 24 cards ---------------- */
function cardHTML(d) {
  return '<article class="prod" data-slug="' + d.slug + '">' +
    '<i class="glint" aria-hidden="true"></i>' +
    '<div class="slot">' +
      '<canvas class="dish3d" role="img" aria-label="' + esc(d.name + ', ' + d.dish + ' (3D model, turns when you point at it)') + '"></canvas>' +
      '<span class="dish-grab" aria-hidden="true"></span>' +
      (d.tag ? '<span class="prod-tag">' + esc(d.tag) + '</span>' : '') + markHTML(d) + '</div>' +
    '<div class="prod-body">' +
      '<h4 class="prod-title"><a href="#/product/' + d.slug + '">' + esc(d.name) + '</a></h4>' +
      '<p class="prod-dish">' + esc(d.dish) + '</p>' +
      '<p class="prod-desc">' + esc(d.desc) + '</p>' +
      '<div class="prod-foot"><span class="prod-price">' + priceHTML(d) + '<small>/ ' + esc(UNIT[d.unit] || d.unit) + '</small></span>' +
        '<span class="prod-action" data-ctl="' + d.cartId + '"></span></div>' +
    '</div></article>';
}

(function buildCatalog() {
  const root = document.getElementById('catalog');
  root.innerHTML = CATS.map(c => {
    const items = DISHES.filter(d => d.cat === c.key);
    return '<div class="cat-block" id="cat-' + c.key + '">' +
      '<div class="cat-block-head"><h3>' + esc(c.label) + '</h3><p>' + esc(c.en) + ' · ' + esc(NOTES[c.key] || '') + '</p></div>' +
      '<div class="prod-rail"><button type="button" class="rail-btn rail-prev" data-dir="-1" aria-label="Previous ' + esc(c.label) + '" hidden>←</button>' +
      '<div class="prod-track">' + items.map(cardHTML).join('') + '</div>' +
      '<button type="button" class="rail-btn rail-next" data-dir="1" aria-label="Next ' + esc(c.label) + '" hidden>→</button></div></div>';
  }).join('');
  // endless rails: the cards are repeated on both sides, so the arrows (and swiping) never hit an end
  root.querySelectorAll('.prod-rail').forEach(rail => {
    const track = rail.querySelector('.prod-track'), prev = rail.querySelector('.rail-prev'), next = rail.querySelector('.rail-next');
    const orig = [...track.children];
    orig.forEach(c => { const k = c.cloneNode(true); k.classList.add('prod-clone'); track.appendChild(k); });
    orig.slice().reverse().forEach(c => { const k = c.cloneNode(true); k.classList.add('prod-clone'); track.insertBefore(k, track.firstChild); });
    const geo = () => {                         // measured from the real cards (the copies may be hidden)
      const step = orig[1].getBoundingClientRect().left - orig[0].getBoundingClientRect().left;
      return { step, per: Math.max(1, Math.round(track.clientWidth / step)), set: step * orig.length };
    };
    let looping = null, idle = 0, goal = null;
    const setSnap = on => { track.style.scrollSnapType = on ? '' : 'none'; };
    const fit = () => {                         // loop only when the cards don't all fit on screen
      const g = geo(), want = orig.length > g.per;
      rail.classList.toggle('is-loop', want);
      prev.hidden = next.hidden = !want;
      if (want !== looping) { looping = want; setSnap(false); track.scrollLeft = want ? g.set : 0; setTimeout(() => setSnap(true), 60); }
    };
    const settle = () => {                      // when the track rests in a copy, hop back to the same spot in the middle set
      if (!looping) return;
      const g = geo(), x = track.scrollLeft;
      if (x < g.set - 2 || x > 2 * g.set - 2 + 1) {
        const nx = ((x - g.set) % g.set + g.set) % g.set + g.set;
        setSnap(false); track.scrollLeft = nx; goal = null; setTimeout(() => setSnap(true), 60);
      }
    };
    track.addEventListener('scroll', () => { clearTimeout(idle); idle = setTimeout(settle, 140); }, { passive: true });
    new ResizeObserver(fit).observe(track);
    // drag the cards with a mouse too (touch screens and trackpads already swipe on their own); the dish keeps its own drag
    let dn = null, dx0 = 0, ds0 = 0, dmoved = false;
    track.addEventListener('pointerdown', e => {
      if (e.pointerType !== 'mouse' || e.button > 0 || e.target.closest('.dish-grab,.rail-btn,button,[data-ctl]')) return;
      dn = e.pointerId; dx0 = e.clientX; ds0 = track.scrollLeft; dmoved = false;
    });
    window.addEventListener('pointermove', e => {
      if (e.pointerId !== dn) return;
      if (!dmoved && Math.abs(e.clientX - dx0) > 6) { dmoved = true; track.classList.add('is-dragging'); }
      if (dmoved) track.scrollLeft = ds0 - (e.clientX - dx0);
    });
    const dend = e => {
      if (e.pointerId !== dn) return;
      dn = null;
      if (dmoved) {
        const g = geo(), snapTo = Math.round(track.scrollLeft / g.step) * g.step;
        track.classList.remove('is-dragging'); track.scrollTo({ left: snapTo, behavior: 'smooth' });
        const stop = ev => { ev.stopPropagation(); ev.preventDefault(); };
        track.addEventListener('click', stop, { capture: true, once: true }); setTimeout(() => track.removeEventListener('click', stop, true), 50);
      }
    };
    window.addEventListener('pointerup', dend); window.addEventListener('pointercancel', dend);
    // a slight sideways nudge, once, the first time a set of cards comes into view: it says "these slide"
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      let hinted = false, touched = false;
      ['pointerdown', 'wheel', 'touchstart', 'click'].forEach(t => rail.addEventListener(t, () => { touched = true; }, { passive: true, capture: true }));
      new IntersectionObserver((es, o) => {
        if (!es[0].isIntersecting || hinted) return;
        hinted = true; o.disconnect();
        setTimeout(() => {
          if (touched) return;
          const g = geo(), amp = Math.min(46, g.step * 0.16), t0 = performance.now(), dur = 1500, x0 = track.scrollLeft;
          setSnap(false);
          const tick = now => {
            const k = Math.min(1, (now - t0) / dur);
            if (touched) { setSnap(true); return; }
            track.scrollLeft = x0 + amp * Math.sin(Math.PI * k) * Math.sin(Math.PI * k) * (1 - 0.0 * k);   // out and back, eased
            if (k < 1) requestAnimationFrame(tick); else { track.scrollLeft = x0; setTimeout(() => setSnap(true), 60); }
          };
          requestAnimationFrame(tick);
        }, 900);
      }, { threshold: 0.6 }).observe(rail);
    }
    rail.addEventListener('click', e => {
      const b = e.target.closest('.rail-btn');
      if (!b || !looping) return;
      const g = geo();
      goal = (goal == null ? Math.round(track.scrollLeft / g.step) * g.step : goal) + (+b.dataset.dir) * g.step * g.per;
      track.scrollTo({ left: goal, behavior: 'smooth' });
      clearTimeout(idle); idle = setTimeout(() => { goal = null; settle(); }, 900);
    });
    fit();
  });
  // the whole card is clickable (buttons keep their own job)
  root.addEventListener('click', e => {
    if (e.target.closest('[data-ctl],a')) return;
    const card = e.target.closest('.prod');
    if (card) location.hash = '#/product/' + card.dataset.slug;
  });
  renderControls();
})();

/* ---------------- Product page ---------------- */
const rootEl = document.documentElement;
const pdp = document.getElementById('product');
const heroVideo = document.getElementById('heroVideo');
const homeTitle = document.title;
let viewer = null, viewerLoading = 0, curSlug = null, homeY = 0, popped = false;

// split a name into two balanced lines for the giant headline
function splitName(n) {
  const w = n.split(' ');
  if (w.length < 2) return [n];
  let best = 1, bd = 1e9;
  for (let i = 1; i < w.length; i++) {
    const dd = Math.abs(w.slice(0, i).join(' ').length - w.slice(i).join(' ').length);
    if (dd < bd) { bd = dd; best = i; }
  }
  return [w.slice(0, best).join(' '), w.slice(best).join(' ')];
}

function pdpHTML(d) {
  const cat = CATS.find(c => c.key === d.cat);
  const prev = DISHES[(d.i - 1 + N) % N], next = DISHES[(d.i + 1) % N];
  const more = DISHES.filter(x => x.cat === d.cat && x !== d).slice(0, 3);
  const lines = splitName(d.name);
  const len = Math.max.apply(null, lines.map(l => l.length));
  return '<div class="pdp-hero">' +
    '<div class="pdp-stage" data-pdp-stage role="img" aria-label="' + esc(d.name + ', ' + d.dish + '') + '">' +
      '<p class="pdp-status" data-pdp-status></p>' +
      '<p class="pdp-hint" data-pdp-hint><span aria-hidden="true">↻</span> Drag to turn it</p></div>' +
    '<div class="pdp-inner">' +
      '<div class="pdp-top"><a href="#cat-' + d.cat + '" class="pdp-back" data-back="' + d.cat + '"><span aria-hidden="true">←</span> All products</a>' +
        '<p class="pdp-crumb">' + esc(cat.label) + ' <i></i> ' + pad(d.i + 1) + ' / ' + N + '</p></div>' +
      '<h1 class="pdp-name" style="--len:' + len + '" aria-label="' + esc(d.name) + '">' + lines.map(l => '<span>' + esc(l) + '</span>').join('') + '</h1>' +
      '<div class="pdp-left">' +
        (d.tag ? '<span class="pdp-tag">' + esc(d.tag) + '</span>' : '') + (d.mark ? markHTML(d).replace('prod-mark', 'prod-mark pdp-mark') : '') +
        '<p class="pdp-dish">' + esc(d.dish) + '</p>' +
        '<p class="pdp-desc">' + esc(d.desc) + '</p></div>' +
      '<div class="pdp-right">' +
        '<p class="pdp-price">' + priceHTML(d) + '<small>/ ' + esc(UNIT[d.unit] || d.unit) + '</small></p>' +
        '<div class="pdp-buy" data-ctl="' + d.cartId + '" data-style="pdp"></div>' +
        '<p class="pdp-note">Order here and finish on WhatsApp. Collect from Carlton or Brunswick East.</p></div>' +
    '</div></div>' +
    '<div class="pdp-band"><div class="pdp-wrap">' +
      '<dl class="pdp-facts">' +
        '<div><dt>Origin</dt><dd>' + esc(d.origin) + '</dd></div>' +
        '<div><dt>Serve</dt><dd>' + esc(d.serve) + '</dd></div>' +
        '<div><dt>Contains</dt><dd>' + esc(d.contains) + '</dd></div></dl>' +
      '<nav class="pdp-pager" aria-label="More products">' +
        '<a href="#/product/' + prev.slug + '"><small>← Previous</small><b>' + esc(prev.name) + '</b></a>' +
        '<a href="#/product/' + next.slug + '"><small>Next →</small><b>' + esc(next.name) + '</b></a></nav>' +
    '</div></div>' +
    '<div class="pdp-wrap pdp-wrap-more">' +
      '<section class="pdp-more"><h2>More from ' + esc(cat.label) + '</h2><div class="prod-grid">' + more.map(cardHTML).join('') + '</div></section>' +
    '</div>';
}

function mountViewer(d) {
  const stage = pdp.querySelector('[data-pdp-stage]');
  const status = pdp.querySelector('[data-pdp-status]');
  const hint = pdp.querySelector('[data-pdp-hint]');
  const my = ++viewerLoading;
  const opts = {
    base: BASE3D,
    onStatus: t => { status.textContent = t || ''; status.classList.toggle('is-on', !!t); },
    onInteract: () => hint.classList.add('is-gone')
  };
  import('../3d/vetrina/dish-viewer.js').then(m => {
    if (my !== viewerLoading || curSlug !== d.slug) return;
    viewer = m.createDishViewer(stage, d, opts);
  }).catch(() => { status.textContent = 'The 3D view could not load.'; status.classList.add('is-on'); });
}

function showProduct(d) {
  const entering = !rootEl.classList.contains('is-pdp');
  if (entering) {
    homeY = window.scrollY;
    if (heroVideo) heroVideo.pause();
    rootEl.classList.add('is-pdp');
  }
  if (curSlug === d.slug) return;
  curSlug = d.slug;
  if (viewer) { viewer.dispose(); viewer = null; }
  pdp.innerHTML = pdpHTML(d);
  pdp.hidden = false;
  renderControls();
  document.title = d.name + ' · Ferretti & Figlia';
  window.scrollTo({ top: 0, behavior: 'instant' });
  mountViewer(d);
}

function hideProduct() {
  viewerLoading++;
  if (viewer) { viewer.dispose(); viewer = null; }
  curSlug = null;
  pdp.hidden = true; pdp.innerHTML = '';
  rootEl.classList.remove('is-pdp');
  document.title = homeTitle;
  if (heroVideo) { const p = heroVideo.play(); if (p && p.catch) p.catch(() => {}); }
}

function scrollToHash(smooth) {
  const id = decodeURIComponent((location.hash || '').slice(1));
  if (!id || id.charAt(0) === '/') return;
  const el = document.getElementById(id);
  if (!el) return;
  const head = (document.querySelector('[data-ff-head]') || { offsetHeight: 0 }).offsetHeight;
  const y = el.getBoundingClientRect().top + window.scrollY - head - (id.indexOf('cat-') === 0 ? 24 : 0);
  window.scrollTo({ top: y, behavior: smooth ? 'smooth' : 'instant' });
}

function parseRoute() {
  const m = /^#\/product\/([a-z0-9-]+)/.exec(location.hash);
  return m ? (BY_SLUG[m[1]] || null) : null;
}
function onRoute() {
  const d = parseRoute();
  const wasPdp = rootEl.classList.contains('is-pdp');
  if (d) showProduct(d);
  else {
    if (wasPdp) hideProduct();
    if (wasPdp && popped) requestAnimationFrame(() => window.scrollTo({ top: homeY, behavior: 'instant' }));
    else scrollToHash(!wasPdp);
  }
  popped = false;
}
window.addEventListener('popstate', () => { popped = true; });
window.addEventListener('hashchange', onRoute);

// A bad product link falls back to the home page
if (/^#\/product\//.test(location.hash) && !parseRoute()) { history.replaceState(null, '', location.pathname + location.search); rootEl.classList.remove('is-pdp'); }
if (parseRoute()) showProduct(parseRoute());
else if (location.hash) setTimeout(() => scrollToHash(false), 60);

updateCart();

// Header "Order" button: opens the order list when there is one, otherwise jumps to the counters
document.querySelector('[data-ff-order]')?.addEventListener('click', () => {
  const sum = document.querySelector('.cart-summary');
  if (!dock.hidden && sum) sum.click();
  else location.hash = '#cat-pasticceria';
});

// the dishes in the cards are live 3D models (one shared renderer, loaded lazily as cards come into view)
// (after the page has loaded and the browser is idle, so the hero and the first paint get the whole connection)
{ const go = () => (window.requestIdleCallback ? requestIdleCallback(() => import('../3d/vetrina/card-dishes.js').catch(() => {}), { timeout: 2000 }) : setTimeout(() => import('../3d/vetrina/card-dishes.js').catch(() => {}), 400));
  document.readyState === 'complete' ? go() : addEventListener('load', go, { once: true }); }
