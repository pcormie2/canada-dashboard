// Password screen. The data file is encrypted (AES-256-GCM, key from the password by PBKDF2), so without the password there is nothing to read.
// After a correct password the browser keeps the key, not the password, for 7 days on this device. Lock removes it.
{
const DAYS = 7, b64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), box = document.getElementById('gate'), form = box.querySelector('form'), msg = box.querySelector('[role=status]'), pw = box.querySelector('input'), btn = box.querySelector('button');
const db = () => new Promise((ok, no) => { const r = indexedDB.open('dash-gate', 1); r.onupgradeneeded = () => r.result.createObjectStore('k'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) });
const store = async (mode, f) => { const d = await db(); try { return await new Promise((ok, no) => { const t = d.transaction('k', mode), q = f(t.objectStore('k')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error) }) } finally { d.close() } };
const forget = () => store('readwrite', s => s.delete('key')).catch(() => { });
const open = async (key, f) => {
  const zip = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64(f.iv) }, key, b64(f.data));
  return JSON.parse(await new Response(new Blob([zip]).stream().pipeThrough(new DecompressionStream('gzip'))).text());
};
let until = 0;
const lock = async () => { await forget(); location.reload() };
const enter = () => {
  box.remove(); document.body.classList.remove('locked');
  const b = document.getElementById('lock'); b.hidden = false; b.onclick = lock;
  document.addEventListener('visibilitychange', () => { if (!document.hidden && until && Date.now() > until) lock() });
};
window.DATA = (async () => {
  const r = await fetch('data.enc.json', { cache: 'no-cache' }); if (!r.ok) { msg.textContent = 'The data file could not be loaded.'; throw Error(r.status) }
  const f = await r.json(), kept = await store('readonly', s => s.get('key')).catch(() => null);
  if (kept) {
    if (kept.until > Date.now() && kept.until <= Date.now() + DAYS * 864e5 && kept.salt === f.salt) try { const d = await open(kept.key, f); until = kept.until; enter(); return d } catch (e) { }
    await forget();
  }
  box.classList.add('ready'); pw.focus();
  return new Promise(ok => form.onsubmit = async e => {
    e.preventDefault(); if (btn.disabled) return; btn.disabled = true; msg.textContent = 'Checking…';
    try {
      const text = pw.value.normalize('NFKC').trim().toLowerCase().split(/[\s-]+/).join('-');
      const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(text), 'PBKDF2', false, ['deriveKey']);
      const key = await crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: b64(f.salt), iterations: f.rounds }, base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
      const d = await open(key, f); until = Date.now() + DAYS * 864e5;
      await store('readwrite', s => s.put({ key, until, salt: f.salt }, 'key')).catch(() => { }); // private windows may refuse: then it asks again next time
      enter(); ok(d);
    } catch (x) { msg.textContent = x?.name === 'OperationError' ? 'That password is not right. Try again.' : 'This browser could not open the data. Update it and try again.'; btn.disabled = false; pw.select() }
  });
})();
}
