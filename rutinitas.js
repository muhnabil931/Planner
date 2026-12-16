'use strict';
/* Rutinitas: (1) tugas berulang yang otomatis muncul di agenda, (2) templat rutinitas yang bisa diterapkan sekali tekan.
   Aturan dan templat disimpan di daftar `routines` dan ikut disinkronkan lewat akun (lihat firebase-sync.js).
   Tugas hasil pengulangan adalah tugas biasa dengan id tetap `rec-<idAturan>-<tanggal>`, sehingga dua perangkat
   yang membuatnya bersamaan tidak menghasilkan tugas ganda, dan tugas yang sudah dihapus tidak dibuat lagi. */
let routines = (() => { try { const v = JSON.parse(localStorage.getItem('planner.routines.v1') || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } })();

(() => {
  const root = document.getElementById('rutinMode');
  if (!root) return;
  const HORIZON = 14;                                   // hari ke depan yang dibuatkan tugasnya
  const DAY = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'], ORDER = [1, 2, 3, 4, 5, 6, 0];
  const nowISO = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return iso(d); };
  const dowOf = s => new Date(s + 'T12:00:00').getDay();
  const addDaysISO = (s, n) => { const d = new Date(s + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
  const readDel = () => { try { return JSON.parse(localStorage.getItem('my-planner.deleted.v1') || '{}') || {}; } catch { return {}; } };
  const persistRoutines = () => { localStorage.setItem('planner.routines.v1', JSON.stringify(routines)); draw(); window.PlannerSync?.changed(); };
  const rules = () => routines.filter(r => r && r.kind === 'rule');
  const templates = () => routines.filter(r => r && r.kind === 'template');
  const cap = s => s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : s;

  /* ---------- Pembuatan tugas dari aturan berulang ---------- */
  let generating = false;
  function ruleApplies(r, date) {
    return r.active !== false && (r.days || []).includes(dowOf(date)) && (!r.start || date >= r.start) && (!r.end || date <= r.end);
  }
  function generateRecurring() {
    if (generating) return 0;
    generating = true;
    let added = 0;
    try {
      const list = rules().filter(r => r.active !== false);
      if (!list.length) return 0;
      const deleted = readDel(), have = new Set(tasks.map(t => t.id)), t0 = nowISO();
      for (let i = 0; i < HORIZON; i++) {
        const date = addDaysISO(t0, i);
        for (const r of list) {
          if (!ruleApplies(r, date)) continue;
          const id = `rec-${r.id}-${date}`;
          if (have.has(id) || deleted[id]) continue;
          tasks.push({ id, title: r.title, note: r.note || '', date, time: r.time || '', shift: r.time ? shiftForTime(r.time) : (r.shift || 'Pagi'), priority: r.priority || 'Sedang', done: false, recId: r.id, updatedAt: Date.now() });
          have.add(id); added++;
        }
      }
      if (added) save();
    } finally { generating = false; }
    return added;
  }
  /* Perubahan aturan diterapkan ke tugas mendatang yang belum selesai. */
  function syncRuleToFuture(r) {
    const t0 = nowISO(); let changed = false;
    tasks = tasks.filter(t => {
      if (t.recId !== r.id || t.done || t.date < t0) return true;
      if (r.active !== false && !ruleApplies(r, t.date)) { window.PlannerSync?.remove(t.id); changed = true; return false; }
      return true;
    });
    for (const t of tasks) {
      if (t.recId !== r.id || t.done || t.date < t0) continue;
      const time = r.time || '', shift = time ? shiftForTime(time) : (r.shift || 'Pagi');
      if (t.title !== r.title || (t.note || '') !== (r.note || '') || (t.time || '') !== time || t.shift !== shift || t.priority !== (r.priority || 'Sedang')) {
        Object.assign(t, { title: r.title, note: r.note || '', time, shift, priority: r.priority || 'Sedang', updatedAt: Date.now() }); changed = true;
      }
    }
    if (changed) save();
  }

  /* ---------- Templat ---------- */
  function parseItems(text) {
    const items = []; let shift = '';
    for (let line of String(text || '').split(/\r?\n/)) {
      line = line.trim().replace(/^[-•*]\s*/, '');
      if (!line) continue;
      const sh = /^shift\s+(pagi|sore|malam)\s*:?$/i.exec(line);
      if (sh) { shift = cap(sh[1]); continue; }
      let time = '';
      const m = /^(\d{1,2})[:.](\d{2})\s+(.*)$/.exec(line);
      if (m && +m[1] < 24 && +m[2] < 60) { time = String(+m[1]).padStart(2, '0') + ':' + m[2]; line = m[3]; }
      let priority = 'Sedang';
      line = line.replace(/\s#(tinggi|sedang|rendah)\b/i, (_, p) => { priority = cap(p); return ''; }).trim();
      if (!line) continue;
      items.push({ title: line.slice(0, 90), time, shift: time ? shiftForTime(time) : (shift || 'Pagi'), priority });
    }
    return items.slice(0, 30);
  }
  function itemsToText(items) {
    let cur = 'Pagi'; const out = [];
    for (const i of items) {
      if (!i.time && i.shift !== cur) { out.push(`Shift ${i.shift}:`); cur = i.shift; }
      out.push(`${i.time ? i.time + ' ' : ''}${i.title}${i.priority && i.priority !== 'Sedang' ? ' #' + i.priority.toLowerCase() : ''}`);
    }
    return out.join('\n');
  }
  function applyTemplate(tpl, date) {
    for (const it of tpl.items || []) tasks.push({ id: crypto.randomUUID(), title: it.title, note: '', date, time: it.time || '', shift: it.time ? shiftForTime(it.time) : (it.shift || 'Pagi'), priority: it.priority || 'Sedang', done: false, updatedAt: Date.now() });
    save();
  }

  /* ---------- Jendela isian ---------- */
  function modal(title, inner, onSubmit, submitLabel = 'Simpan') {
    let bd = document.getElementById('rutinModal');
    if (!bd) {
      bd = document.createElement('div'); bd.id = 'rutinModal'; bd.className = 'modal-backdrop'; document.body.appendChild(bd);
      bd.addEventListener('click', e => { if (e.target === bd) bd.classList.remove('open'); });
      document.addEventListener('keydown', e => { if (e.key === 'Escape') bd.classList.remove('open'); });
    }
    bd.innerHTML = `<form class="modal"><h2>${esc(title)}</h2>${inner}<div class="form-actions"><button type="button" class="cancel" data-close>Batal</button><button class="save" type="submit">${esc(submitLabel)}</button></div></form>`;
    const form = bd.querySelector('form');
    form.querySelector('[data-close]').onclick = () => bd.classList.remove('open');
    form.onsubmit = e => { e.preventDefault(); if (onSubmit(form) !== false) bd.classList.remove('open'); };
    bd.classList.add('open');
    return form;
  }
  const dayChips = days => ORDER.map(d => `<label class="rt-day"><input type="checkbox" name="d" value="${d}" ${days.includes(d) ? 'checked' : ''}><span>${DAY[d]}</span></label>`).join('');

  function ruleForm(rule) {
    const r = rule || { title: '', note: '', time: '', shift: 'Pagi', priority: 'Sedang', days: [1, 2, 3, 4, 5], start: nowISO(), end: '' };
    const form = modal(rule ? 'Edit tugas berulang' : 'Tugas berulang baru', `
      <div class="field"><label>Nama tugas</label><input name="title" maxlength="90" required value="${esc(r.title)}" placeholder="Contoh: Olahraga pagi"></div>
      <div class="field"><label>Catatan <span style="font-weight:400">(opsional)</span></label><input name="note" maxlength="120" value="${esc(r.note || '')}"></div>
      <div class="field"><label>Hari berulang</label><div class="rt-days">${dayChips(r.days || [])}</div><div class="rt-presets"><button type="button" data-preset="all">Setiap hari</button><button type="button" data-preset="work">Hari kerja</button><button type="button" data-preset="weekend">Akhir pekan</button></div></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><div class="field"><label>Jam <span style="font-weight:400">(opsional)</span></label><input type="time" name="time" value="${esc(r.time || '')}"></div><div class="field"><label>Shift</label><select name="shift"><option>Pagi</option><option>Sore</option><option>Malam</option></select></div></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px"><div class="field"><label>Prioritas</label><select name="priority"><option>Tinggi</option><option>Sedang</option><option>Rendah</option></select></div><div class="field"><label>Mulai</label><input type="date" name="start" value="${esc(r.start || nowISO())}" required></div></div>
      <div class="field"><label>Berakhir <span style="font-weight:400">(opsional)</span></label><input type="date" name="end" value="${esc(r.end || '')}"><small>Kosongkan agar berulang terus. Tugas dibuat otomatis untuk ${HORIZON} hari ke depan setiap kali Planner dibuka.</small></div>`,
      f => {
        const days = [...f.querySelectorAll('input[name=d]:checked')].map(x => +x.value);
        if (!days.length) { toast('Pilih minimal satu hari'); return false; }
        const v = { title: f.title.value.trim(), note: f.note.value.trim(), days, time: f.time.value, shift: f.time.value ? shiftForTime(f.time.value) : f.shift.value, priority: f.priority.value, start: f.start.value, end: f.end.value, updatedAt: Date.now() };
        if (v.end && v.end < v.start) { toast('Tanggal berakhir harus setelah tanggal mulai'); return false; }
        let item;
        if (rule) { item = routines.find(x => x.id === rule.id); Object.assign(item, v); }
        else { item = { id: crypto.randomUUID(), kind: 'rule', active: true, ...v }; routines.push(item); }
        persistRoutines(); syncRuleToFuture(item); generateRecurring(); draw();
        toast(rule ? 'Tugas berulang diperbarui' : 'Tugas berulang disimpan');
      });
    form.shift.value = r.shift || 'Pagi'; form.priority.value = r.priority || 'Sedang';
    const syncShift = () => { form.shift.disabled = !!form.time.value; if (form.time.value) form.shift.value = shiftForTime(form.time.value); };
    form.time.oninput = syncShift; syncShift();
    form.querySelectorAll('[data-preset]').forEach(b => b.onclick = () => {
      const set = { all: [0, 1, 2, 3, 4, 5, 6], work: [1, 2, 3, 4, 5], weekend: [0, 6] }[b.dataset.preset];
      form.querySelectorAll('input[name=d]').forEach(x => x.checked = set.includes(+x.value));
    });
  }
  function templateForm(tpl, prefill) {
    const t = tpl || { name: '', items: [] };
    modal(tpl ? 'Edit templat' : 'Templat rutinitas baru', `
      <div class="field"><label>Nama templat</label><input name="name" maxlength="60" required value="${esc(t.name || prefill?.name || '')}" placeholder="Contoh: Rutinitas pagi"></div>
      <div class="field"><label>Isi templat <span style="font-weight:400">(satu tugas per baris)</span></label><textarea name="items" rows="9" required placeholder="06:00 Olahraga&#10;07:00 Sarapan dan siapkan hari&#10;Shift Sore:&#10;Cek surel #tinggi">${esc(prefill?.text ?? itemsToText(t.items || []))}</textarea><small>Awali dengan jam (06:00) agar shift mengikuti jam. Tanpa jam, tulis baris “Shift Sore:” sebelum tugasnya. Tambah #tinggi atau #rendah untuk prioritas.</small></div>`,
      f => {
        const items = parseItems(f.items.value);
        if (!items.length) { toast('Isi templat belum memuat tugas'); return false; }
        if (tpl) Object.assign(routines.find(x => x.id === tpl.id), { name: f.name.value.trim(), items, updatedAt: Date.now() });
        else routines.push({ id: crypto.randomUUID(), kind: 'template', name: f.name.value.trim(), items, updatedAt: Date.now() });
        persistRoutines(); toast('Templat disimpan');
      });
  }
  function applyForm(tpl) {
    const form = modal(`Terapkan “${tpl.name}”`, `<div class="field"><label>Tanggal</label><input type="date" name="date" required value="${nowISO()}"><small>${(tpl.items || []).length} tugas akan ditambahkan ke tanggal ini.</small></div>`, f => { applyTemplate(tpl, f.date.value); toast(`${tpl.items.length} tugas ditambahkan`); }, 'Terapkan');
    form.date.focus();
  }

  /* ---------- Tampilan ---------- */
  function scheduleText(r) {
    const d = (r.days || []).slice().sort((a, b) => ORDER.indexOf(a) - ORDER.indexOf(b));
    const txt = d.length === 7 ? 'Setiap hari' : d.length === 5 && [1, 2, 3, 4, 5].every(x => d.includes(x)) ? 'Hari kerja (Sen–Jum)' : d.map(x => DAY[x]).join(', ');
    return txt + (r.time ? ` · ${r.time}` : ` · Shift ${r.shift || 'Pagi'}`);
  }
  function draw() {
    const rl = rules(), tl = templates();
    root.innerHTML = `<div class="plan-toolbar"><div><h2>Rutinitas</h2><p>Tugas berulang muncul otomatis di agenda. Templat adalah paket tugas yang bisa ditambahkan sekali tekan ke hari mana pun.</p></div></div>
<div class="rt-head"><h3>Tugas berulang</h3><button class="add" id="rtAddRule" type="button">＋ Tugas berulang</button></div>
<div class="plan-list">${rl.length ? rl.map(r => `<article class="plan-card ${r.active === false ? 'rt-off' : ''}"><div class="plan-head"><div><div class="plan-name">${esc(r.title)}${r.active === false ? ' <span class="rt-badge">dijeda</span>' : ''}</div><div class="plan-meta">${esc(scheduleText(r))} · prioritas ${esc(r.priority || 'Sedang')}${r.end ? ` · sampai ${esc(r.end)}` : ''}</div></div><div class="plan-actions"><button data-rt-toggle="${r.id}">${r.active === false ? 'Aktifkan' : 'Jeda'}</button><button data-rt-edit="${r.id}">Edit</button><button class="danger" data-rt-del="${r.id}">Hapus</button></div></div></article>`).join('') : '<div class="plan-empty">Belum ada tugas berulang. Contoh: “Olahraga pagi” setiap hari kerja.</div>'}</div>
<div class="rt-head"><h3>Templat rutinitas</h3><div class="rt-btns"><button class="cancel" id="rtFromToday" type="button">Simpan agenda hari ini</button><button class="add" id="rtAddTpl" type="button">＋ Templat</button></div></div>
<div class="plan-list">${tl.length ? tl.map(t => `<article class="plan-card"><div class="plan-head"><div><div class="plan-name">${esc(t.name)}</div><div class="plan-meta">${(t.items || []).length} tugas · ${esc((t.items || []).slice(0, 3).map(i => i.title).join(', '))}${(t.items || []).length > 3 ? '…' : ''}</div></div><div class="plan-actions"><button data-rt-apply="${t.id}">Terapkan</button><button data-rt-tedit="${t.id}">Edit</button><button class="danger" data-rt-del="${t.id}">Hapus</button></div></div></article>`).join('') : '<div class="plan-empty">Belum ada templat. Simpan agenda suatu hari sebagai templat, atau buat dari nol.</div>'}</div>`;
  }
  root.addEventListener('click', e => {
    const q = a => e.target.closest(`[${a}]`);
    if (e.target.closest('#rtAddRule')) return ruleForm();
    if (e.target.closest('#rtAddTpl')) return templateForm();
    if (e.target.closest('#rtFromToday')) {
      const own = tasks.filter(t => t.date === nowISO() && !t.recId).sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
      if (!own.length) { toast('Agenda hari ini masih kosong'); return; }
      return templateForm(null, { name: '', text: itemsToText(own.map(t => ({ title: t.title, time: t.time || '', shift: t.shift || 'Pagi', priority: t.priority || 'Sedang' }))) });
    }
    let b;
    if ((b = q('data-rt-toggle'))) { const r = routines.find(x => x.id === b.dataset.rtToggle); r.active = r.active === false; r.updatedAt = Date.now(); persistRoutines(); if (r.active) generateRecurring(); toast(r.active ? 'Tugas berulang diaktifkan' : 'Tugas berulang dijeda'); }
    else if ((b = q('data-rt-edit'))) ruleForm(routines.find(x => x.id === b.dataset.rtEdit));
    else if ((b = q('data-rt-tedit'))) templateForm(routines.find(x => x.id === b.dataset.rtTedit));
    else if ((b = q('data-rt-apply'))) applyForm(routines.find(x => x.id === b.dataset.rtApply));
    else if ((b = q('data-rt-del'))) {
      const r = routines.find(x => x.id === b.dataset.rtDel); if (!r) return;
      const isRule = r.kind === 'rule';
      if (!confirm(isRule ? `Hapus tugas berulang “${r.title}”? Tugas mendatang yang belum selesai ikut dihapus; riwayat yang sudah lewat tetap ada.` : `Hapus templat “${r.name}”?`)) return;
      if (isRule) { const t0 = nowISO(); tasks = tasks.filter(t => { if (t.recId === r.id && !t.done && t.date >= t0) { window.PlannerSync?.remove(t.id); return false; } return true; }); save(); }
      window.PlannerSync?.remove(r.id); routines = routines.filter(x => x.id !== r.id); persistRoutines(); toast('Dihapus');
    }
  });

  window.renderRoutines = () => { generateRecurring(); draw(); };
  window.PlannerRoutines = { generate: generateRecurring };
  const st = document.createElement('style');
  st.textContent = '.rt-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:26px 0 4px}.rt-head h3{margin:0;font:700 16px Manrope,sans-serif;color:var(--cream,#f4ecd8)}.rt-btns{display:flex;gap:8px;flex-wrap:wrap}.rt-days{display:flex;gap:6px;flex-wrap:wrap}.rt-day input{position:absolute;opacity:0;pointer-events:none}.rt-day span{display:inline-block;min-width:42px;text-align:center;padding:8px 6px;border:1px solid #3d4d6b;border-radius:9px;background:#0c111b;color:#c9bfa6;font-size:12px;font-weight:700;cursor:pointer}.rt-day input:checked+span{background:#3a3120;border-color:#d49828;color:#f1c968}.rt-presets{display:flex;gap:6px;margin-top:8px}.rt-presets button{border:1px solid #3d4d6b;background:#131a29;color:#e7dfca;border-radius:99px;padding:5px 10px;font-size:11px}.rt-off{opacity:.62}.rt-badge{font-size:10px;font-weight:700;padding:2px 7px;border-radius:99px;background:#3a3120;color:#f1c968;vertical-align:middle}.modal textarea{width:100%;border:1px solid #3a4a68;border-radius:9px;padding:11px 12px;background:#0c111b;color:#f4ecd8;font:inherit;resize:vertical;outline:none}.modal textarea:focus{border-color:#e3ae3a;box-shadow:0 0 0 3px #d4982833}.task-recur{display:inline-block;margin-left:6px;font-size:11px;color:#d49828}@media(max-width:600px){.rt-head{flex-direction:column;align-items:flex-start}}';
  document.head.appendChild(st);

  document.querySelectorAll('.mode-tab').forEach(b => b.addEventListener('click', () => { root.hidden = b.dataset.mode !== 'rutin'; if (b.dataset.mode === 'rutin') draw(); }));
  /* Tanda ↻ pada tugas hasil pengulangan */
  const _th = window.taskHTML || taskHTML;
  taskHTML = function (t) { const h = _th(t); return t.recId ? h.replace(/(<div class="task-title">[\s\S]*?)(<\/div>)/, '$1<span class="task-recur" title="Tugas berulang">↻</span>$2') : h; };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') window.renderRoutines(); });
  setInterval(() => generateRecurring(), 30 * 60 * 1000);
  window.renderRoutines();
})();
