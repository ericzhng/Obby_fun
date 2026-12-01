// The shop drawer: tabs of cosmetics and level unlocks, try-on preview, in-game purchase dialogs.
import { LEVELS } from './levels.js';
import { priceOf } from './shop.js';
import { wallet, owns, buy, isUnlocked, unlockPrice, unlockWithCoins, previousLevel } from './progress.js';
import { askConfirm } from './dialog.js';
import { CATEGORIES, LEVELS_TAB, WORLD_ICONS, iconFor, categoryForKey } from './shop-catalog.js';

/**
 * api: {
 *   getConfig()            current character config
 *   equip(key, id)         equip an owned option on the character
 *   tryOn(key, id | null)  preview an option on the menu character (null restores the real look)
 *   toast(text)            short message
 *   onChange()             wallet / unlocks / inventory changed: refresh the rest of the UI
 *   confirm(opts)          optional dialog override (defaults to the in-game dialog); used by tests
 * }
 */
export function createShop(api) {
  const ask = api.confirm || askConfirm;
  const panel = document.getElementById('shop-panel');
  const tabsEl = document.getElementById('shop-tabs');
  const gridEl = document.getElementById('shop-grid');
  let tab = CATEGORIES[0].id;
  let selected = null; // { key, id } or { level }

  const isOpen = () => !panel.classList.contains('hidden');

  function open(opts = {}) {
    if (opts.key) {
      const cat = categoryForKey(opts.key);
      if (cat) tab = cat.id;
      selected = { key: opts.key, id: opts.id };
      api.tryOn(opts.key, opts.id);
    } else if (opts.level) {
      tab = LEVELS_TAB.id;
      selected = { level: opts.level };
    } else if (opts.tab) {
      tab = opts.tab;
    }
    panel.classList.remove('hidden');
    render();
  }

  function close() {
    panel.classList.add('hidden');
    selected = null;
    api.tryOn(null, null);
  }

  function select(sel) {
    selected = sel;
    if (sel.key) api.tryOn(sel.key, sel.id);
    render();
  }

  function el(tag, className, text) {
    const e = document.createElement(tag);
    if (className) e.className = className;
    if (text !== undefined) e.textContent = text;
    return e;
  }

  async function buyCosmetic(cat, opt, price) {
    if (wallet() < price) {
      api.toast(`Need 🪙 ${price - wallet()} more for ${opt.label}. Collect coins, find clues and clear levels to earn them.`);
      return;
    }
    const ok = await ask({
      title: `Buy ${opt.label}?`,
      message: `${opt.label} costs 🪙 ${price}. You have 🪙 ${wallet()}, so you will have 🪙 ${wallet() - price} left.`,
      confirmLabel: `Buy for 🪙 ${price}`,
    });
    if (!ok) return;
    const res = buy(cat.key, opt.id);
    if (!res.ok) {
      api.toast(`Could not buy ${opt.label}: ${res.reason}.`);
      return;
    }
    api.equip(cat.key, opt.id); // buying equips it right away
    api.toast(`🛍️ Bought and equipped ${opt.label}!`);
    api.onChange();
    render();
  }

  async function buyLevel(id) {
    const name = LEVELS[id].name;
    const price = unlockPrice(id);
    if (wallet() < price) {
      api.toast(`Need 🪙 ${price - wallet()} more to unlock ${name}, or clear ${LEVELS[previousLevel(id)].name} to unlock it for free.`);
      return;
    }
    const ok = await ask({
      title: `Unlock ${name}?`,
      message: `Unlock it now for 🪙 ${price}? You have 🪙 ${wallet()}. (Clearing ${LEVELS[previousLevel(id)].name} would unlock it for free.)`,
      confirmLabel: `Unlock for 🪙 ${price}`,
    });
    if (!ok) return;
    const res = unlockWithCoins(id);
    if (!res.ok) {
      api.toast(`Could not unlock ${name}: ${res.reason}.`);
      return;
    }
    api.toast(`🔓 Unlocked ${name}!`);
    api.onChange();
    render();
  }

  function cosmeticCard(cat, opt) {
    const price = priceOf(cat.key, opt.id);
    const unlocked = owns(cat.key, opt.id);
    const equipped = api.getConfig()[cat.key] === opt.id;
    const isSel = selected && selected.key === cat.key && selected.id === opt.id;
    const card = el('div', `shop-card ${unlocked ? '' : 'locked'} ${equipped ? 'equipped' : ''} ${isSel ? 'selected' : ''}`);
    card.append(el('div', 'shop-icon', iconFor(cat.key, opt.id)), el('div', 'shop-name', opt.label));
    card.append(el('div', 'shop-status', equipped ? 'Equipped' : unlocked ? (price ? 'Owned' : 'Free') : `🔒 Costs 🪙 ${price}`));

    let btn;
    if (equipped) {
      btn = el('button', 'secondary-btn small', 'Equipped ✓');
      btn.disabled = true;
    } else if (unlocked) {
      btn = el('button', 'primary-btn small', 'Equip');
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        api.equip(cat.key, opt.id);
        api.onChange();
        selected = { key: cat.key, id: opt.id };
        render();
      });
    } else {
      const poor = wallet() < price;
      btn = el('button', `primary-btn small ${poor ? 'poor' : ''}`, poor ? `Need 🪙 ${price - wallet()} more` : `Buy · 🪙 ${price}`);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        buyCosmetic(cat, opt, price);
      });
    }
    card.append(btn);
    card.addEventListener('click', () => select({ key: cat.key, id: opt.id }));
    return card;
  }

  function levelCard(id) {
    const unlocked = isUnlocked(id);
    const isSel = selected && selected.level === id;
    const card = el('div', `shop-card shop-level ${unlocked ? 'equipped' : 'locked'} ${isSel ? 'selected' : ''}`);
    card.append(el('div', 'shop-icon', WORLD_ICONS[LEVELS[id].world] || '🏁'), el('div', 'shop-name', LEVELS[id].name));
    card.append(
      el(
        'div',
        'shop-status',
        unlocked ? 'Unlocked' : `🔒 Clear ${LEVELS[previousLevel(id)].name} for free, or unlock now for 🪙 ${unlockPrice(id)}`
      )
    );
    let btn;
    if (unlocked) {
      btn = el('button', 'secondary-btn small', 'Unlocked ✓');
      btn.disabled = true;
    } else {
      const price = unlockPrice(id);
      const poor = wallet() < price;
      btn = el('button', `primary-btn small ${poor ? 'poor' : ''}`, poor ? `Need 🪙 ${price - wallet()} more` : `Unlock · 🪙 ${price}`);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        buyLevel(id);
      });
    }
    card.append(btn);
    card.addEventListener('click', () => select({ level: id }));
    return card;
  }

  function render() {
    tabsEl.innerHTML = '';
    for (const t of [...CATEGORIES, LEVELS_TAB]) {
      const b = el('button', `pill-btn ${t.id === tab ? 'active' : ''}`, t.label);
      b.addEventListener('click', () => {
        tab = t.id;
        selected = null;
        api.tryOn(null, null);
        render();
      });
      tabsEl.appendChild(b);
    }
    gridEl.innerHTML = '';
    if (tab === LEVELS_TAB.id) {
      Object.keys(LEVELS)
        .filter((id) => id !== 'easy')
        .forEach((id) => gridEl.appendChild(levelCard(id)));
    } else {
      const cat = CATEGORIES.find((c) => c.id === tab);
      cat.options.forEach((opt) => gridEl.appendChild(cosmeticCard(cat, opt)));
    }
  }

  document.getElementById('shop-close-btn').addEventListener('click', close);
  return { open, close, isOpen, refresh: () => isOpen() && render() };
}
