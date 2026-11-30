// The shop must sell exactly what the economy prices, with an icon for every item.
// Usage: node --import ./tools/register.mjs tools/shop-catalog-test.mjs
const stub = () => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : stub()), apply: () => stub(), set: () => true });
globalThis.document = { createElement: () => ({ getContext: () => stub() }) };

const { CATEGORIES, LEVELS_TAB, ICONS, iconFor, categoryForKey, tabIds } = await import('../src/shop-catalog.js');
const { PRICES, LEVEL_ORDER, LEVEL_UNLOCK_PRICE } = await import('../src/shop.js');
const { LEVELS } = await import('../src/levels.js');
const { DEFAULT_CHARACTER } = await import('../src/character.js');

let failures = 0;
const check = (cond, msg) => {
  if (!cond) {
    failures++;
    console.error('FAIL:', msg);
  }
};

// every priced item is listed in some tab
for (const priceKey of Object.keys(PRICES)) {
  const [key, id] = priceKey.split(':');
  const cat = categoryForKey(key);
  check(cat && cat.options.some((o) => o.id === id), `priced item ${priceKey} is not sold in any shop tab`);
}

for (const cat of CATEGORIES) {
  const seen = new Set();
  for (const opt of cat.options) {
    check(!seen.has(opt.id), `${cat.id}: duplicate option ${opt.id}`);
    seen.add(opt.id);
    check(opt.label && opt.label.length > 0, `${cat.id}/${opt.id} has no label`);
    check(`${cat.key}:${opt.id}` in ICONS, `${cat.key}:${opt.id} has no icon`);
  }
  // the default look must be free, or new players could start with something they do not own
  check(cat.options.some((o) => o.id === DEFAULT_CHARACTER[cat.key]), `${cat.id}: default ${DEFAULT_CHARACTER[cat.key]} is not an option`);
  check(!PRICES[`${cat.key}:${DEFAULT_CHARACTER[cat.key]}`], `${cat.id}: the default option must be free`);
}

// level unlock prices cover every non-first level, and every level has an entry
check(JSON.stringify(Object.keys(LEVELS)) === JSON.stringify(LEVEL_ORDER), 'level list and order agree');
for (const id of LEVEL_ORDER.slice(1)) check(LEVEL_UNLOCK_PRICE[id] > 0, `level ${id} has no unlock price`);
check(!(LEVEL_ORDER[0] in LEVEL_UNLOCK_PRICE), 'the first level must always be free');
check(iconFor('hairStyle', 'nope') === '✨', 'unknown items get a fallback icon');
check(tabIds().includes(LEVELS_TAB.id) && tabIds().length === CATEGORIES.length + 1, 'tab ids are listed');

if (failures) {
  console.error(`\n${failures} shop catalog check(s) failed`);
  process.exit(1);
}
console.log(`ok: shop sells ${CATEGORIES.reduce((n, c) => n + c.options.length, 0)} cosmetics in ${CATEGORIES.length} tabs, plus ${LEVEL_ORDER.length - 1} level unlocks`);
process.exit(0);
