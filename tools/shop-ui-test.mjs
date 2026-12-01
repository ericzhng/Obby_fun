// Drives the shop drawer through a minimal fake DOM: rendering, try-on, buying, equipping, level unlocks.
// Usage: node --import ./tools/register.mjs tools/shop-ui-test.mjs
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)) };

class El {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.className = '';
    this._text = '';
    this.listeners = {};
    this.disabled = false;
  }
  get classList() {
    const self = this;
    const names = () => self.className.split(/\s+/).filter(Boolean);
    return {
      add: (c) => (self.className = [...new Set([...names(), c])].join(' ')),
      remove: (c) => (self.className = names().filter((x) => x !== c).join(' ')),
      contains: (c) => names().includes(c),
    };
  }
  set textContent(v) {
    this._text = String(v);
    this.children = [];
  }
  get textContent() {
    return this._text;
  }
  set innerHTML(v) {
    this.children = [];
  }
  append(...nodes) {
    this.children.push(...nodes);
  }
  appendChild(n) {
    this.children.push(n);
    return n;
  }
  addEventListener(type, fn) {
    (this.listeners[type] ||= []).push(fn);
  }
  async click() {
    if (this.disabled) return;
    for (const fn of this.listeners.click || []) await fn({ stopPropagation() {} });
    await new Promise((r) => setTimeout(r, 0)); // let async purchase flows finish
  }
  has(cls) {
    return this.classList.contains(cls);
  }
}
const stub = () => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : stub()), apply: () => stub(), set: () => true });
const els = { 'shop-panel': new El('aside'), 'shop-tabs': new El('div'), 'shop-grid': new El('div'), 'shop-close-btn': new El('button') };
els['shop-panel'].className = 'shop-panel hidden';
globalThis.document = {
  getElementById: (id) => els[id] || null,
  createElement: (tag) => (tag === 'canvas' ? { getContext: () => stub() } : new El(tag)),
};

const P = await import('../src/progress.js');
const { createShop } = await import('../src/shop-ui.js');
const { DEFAULT_CHARACTER } = await import('../src/character.js');
const { priceOf } = await import('../src/shop.js');

let failures = 0;
const check = (cond, msg) => {
  if (!cond) {
    failures++;
    console.error('FAIL:', msg);
  }
};

P.resetProgress();
let config = { ...DEFAULT_CHARACTER };
const log = { toasts: [], equips: [], tryOns: [], changes: 0, confirms: [] };
let confirmAnswer = true;
const shop = createShop({
  getConfig: () => config,
  equip: (key, id) => {
    log.equips.push(`${key}:${id}`);
    config = { ...config, [key]: id };
  },
  tryOn: (key, id) => log.tryOns.push(key ? `${key}:${id}` : null),
  toast: (t) => log.toasts.push(t),
  onChange: () => log.changes++,
  confirm: async (opts) => {
    log.confirms.push(opts.title);
    return confirmAnswer;
  },
});

const cards = () => els['shop-grid'].children;
const buttonOf = (card) => card.children[card.children.length - 1];
const nameOf = (card) => card.children[1].textContent;
const cardNamed = (label) => cards().find((c) => nameOf(c) === label);
const tabs = () => els['shop-tabs'].children.map((t) => t.textContent);

// --- opening
check(!shop.isOpen(), 'shop starts closed');
shop.open();
check(shop.isOpen(), 'open() shows the panel');
check(JSON.stringify(tabs()) === JSON.stringify(['Hair', 'Headgear', 'Outfits', 'Back gear', 'Trails', 'Levels']), `tabs: ${tabs()}`);
check(cards().length === 6, `Hair tab shows 6 styles, got ${cards().length}`);

// --- states: free + equipped, free + not equipped, locked
const spiky = cardNamed('Spiky');
check(spiky.has('equipped') && buttonOf(spiky).textContent === 'Equipped ✓' && buttonOf(spiky).disabled, 'current free style is shown as equipped');
const bob = cardNamed('Classic');
check(buttonOf(bob).textContent === 'Equip' && !bob.has('locked'), 'a free style can be equipped');
const ponytail = cardNamed('Ponytail');
check(ponytail.has('locked') && /Need 🪙 5 more/.test(buttonOf(ponytail).textContent), 'a locked style shows how many coins are missing');

// --- poor: buying is refused with a hint, no dialog
await buttonOf(ponytail).click();
check(log.confirms.length === 0 && /Need 🪙 5 more/.test(log.toasts.at(-1) || ''), 'buying without coins shows a hint and no dialog');
check(!P.owns('hairStyle', 'ponytail'), 'nothing was bought');

// --- try-on: selecting a card previews it
await ponytail.listeners.click[0]();
check(log.tryOns.at(-1) === 'hairStyle:ponytail', 'clicking a locked card tries it on');
check(cardNamed('Ponytail').has('selected'), 'the selected card is highlighted');

// --- equip an owned free item
await buttonOf(cardNamed('Classic')).click();
check(config.hairStyle === 'bob' && log.equips.at(-1) === 'hairStyle:bob', 'Equip applies the style');
check(buttonOf(cardNamed('Classic')).textContent === 'Equipped ✓' && buttonOf(cardNamed('Spiky')).textContent === 'Equip', 'equipped state moves to the new item');

// --- earn coins, then buy
P.awardRun({ levelId: 'easy', coinIds: Array.from({ length: 30 }, (_, i) => i), clueIds: [], skips: 0 }); // 40 coins
const wallet0 = P.wallet();

confirmAnswer = false;
await buttonOf(cardNamed('Ponytail')).click();
check(log.confirms.at(-1) === 'Buy Ponytail?' && !P.owns('hairStyle', 'ponytail') && P.wallet() === wallet0, 'cancelling the dialog buys nothing');

confirmAnswer = true;
const changes0 = log.changes;
await buttonOf(cardNamed('Ponytail')).click();
check(P.owns('hairStyle', 'ponytail') && P.wallet() === wallet0 - priceOf('hairStyle', 'ponytail'), 'confirming spends the price and grants the item');
check(config.hairStyle === 'ponytail' && log.equips.at(-1) === 'hairStyle:ponytail', 'a purchase equips the item immediately');
check(log.changes > changes0 && /Bought and equipped Ponytail/.test(log.toasts.at(-1)), 'purchase notifies the UI and shows a toast');
check(cardNamed('Ponytail').has('equipped') && !cardNamed('Ponytail').has('locked'), 'the card now shows as equipped');

// --- another tab + opening directly onto an item
shop.open({ key: 'trail', id: 'fire' });
check(cardNamed('Fire') && cardNamed('Fire').has('selected') && cardNamed('Fire').has('locked'), 'open({key,id}) jumps to the right tab with the item selected');
check(log.tryOns.at(-1) === 'trail:fire', 'and tries it on');

// --- levels tab (wallet is 35 here; level prices run from 20 for the 2nd level up to 110 for the 20th)
const { LEVELS } = await import('../src/levels.js');
const { LEVEL_ORDER, LEVEL_UNLOCK_PRICE } = await import('../src/shop.js');
const [, L1, L2, L3] = LEVEL_ORDER; // L1 is already unlocked here: clearing level 1 earlier unlocked it for free
const last = LEVEL_ORDER[LEVEL_ORDER.length - 1];
shop.open({ level: last });
check(cards().length === LEVEL_ORDER.length - 1 && cards().every((c) => c.has('shop-level')), `Levels tab lists the ${LEVEL_ORDER.length - 1} unlockable levels`);
const levelCard = (id) => cards().find((c) => nameOf(c) === LEVELS[id].name);
check(levelCard(last).has('selected') && levelCard(last).has('locked'), 'open({level}) selects that level');
const missing = LEVEL_UNLOCK_PRICE[last] - P.wallet();
await buttonOf(levelCard(last)).click();
check(!P.isUnlocked(last) && new RegExp(`Need 🪙 ${missing} more`).test(log.toasts.at(-1)), 'a level you cannot afford shows a hint and stays locked');

// level 2 is unlocked already (free, from clearing level 1) and shows that way
check(levelCard(L1).has('equipped') && buttonOf(levelCard(L1)).disabled, 'a level unlocked by playing shows as unlocked');

// an affordable locked level: buying it spends exactly its price
const before = P.wallet();
await buttonOf(levelCard(L2)).click();
check(P.isUnlocked(L2) && P.wallet() === before - LEVEL_UNLOCK_PRICE[L2] && /Unlocked/.test(log.toasts.at(-1)), 'buying a level unlocks it and spends the price');
check(levelCard(L2).has('equipped') && buttonOf(levelCard(L2)).disabled, 'and it shows as unlocked');

// clearing a level unlocks the next one for free
const clear = P.awardRun({ levelId: L2, coinIds: [0, 1, 2], clueIds: [], skips: 0 });
check(clear.unlockedNext === L3, 'clearing a level unlocks the next');
shop.open({ level: L3 });
check(levelCard(L3).has('equipped') && buttonOf(levelCard(L3)).disabled, 'the free unlock shows up in the shop');

// --- closing restores the real look
shop.close();
check(!shop.isOpen() && log.tryOns.at(-1) === null, 'close() hides the panel and restores the character preview');

if (failures) {
  console.error(`\n${failures} shop UI check(s) failed`);
  process.exit(1);
}
console.log('ok: shop UI (render, try-on, equip, buy, cancel, level unlock, close)');
process.exit(0);
