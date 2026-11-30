// In-game confirmation dialog (replaces window.confirm). Resolves true on confirm, false on cancel / Esc.
export function askConfirm({ title, message, confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false }) {
  return new Promise((resolve) => {
    const root = document.createElement('div');
    root.className = 'modal dialog-modal';
    root.innerHTML = `
      <div class="modal-card dialog-card" role="alertdialog" aria-modal="true">
        <h2 data-role="title"></h2>
        <p data-role="message"></p>
        <div class="victory-actions">
          <button class="secondary-btn" data-act="cancel"></button>
          <button class="primary-btn ${danger ? 'danger' : ''}" data-act="ok"></button>
        </div>
      </div>`;
    root.querySelector('[data-role="title"]').textContent = title;
    root.querySelector('[data-role="message"]').textContent = message;
    root.querySelector('[data-act="cancel"]').textContent = cancelLabel;
    root.querySelector('[data-act="ok"]').textContent = confirmLabel;

    const finish = (value) => {
      window.removeEventListener('keydown', onKey, true);
      root.remove();
      resolve(value);
    };
    // Capture phase + stopImmediatePropagation: Esc closes only this dialog, not the panel behind it
    const onKey = (e) => {
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        finish(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    root.addEventListener('click', (e) => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'ok') finish(true);
      else if (act === 'cancel' || e.target === root) finish(false);
    });
    (document.getElementById('app') || document.body).appendChild(root);
    root.querySelector('[data-act="cancel"]').focus(); // the safe choice has focus by default
  });
}
