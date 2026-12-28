document.addEventListener('click', async (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  if ('remove' in b.dataset) b.closest('.row').remove();
  if ('add' in b.dataset) {
    const set = b.closest('fieldset'), rows = set.querySelector('[data-rows]');
    rows.append(set.querySelector('template').content.cloneNode(true));
    rows.lastElementChild.querySelector('input:not([type=hidden])').focus();
  }
  if (b.dataset.copy) {
    const t = b.textContent;
    try { await navigator.clipboard.writeText(document.getElementById(b.dataset.copy).textContent); b.textContent = 'Gekopieerd'; } catch { b.textContent = 'Selecteer en kopieer zelf'; }
    setTimeout(() => { b.textContent = t; }, 2000);
  }
});
document.addEventListener('change', (e) => { if ('autosubmit' in e.target.dataset) e.target.form.requestSubmit(); });
document.addEventListener('submit', (e) => { if (e.target.dataset.confirm && !confirm(e.target.dataset.confirm)) e.preventDefault(); });
