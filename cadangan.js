'use strict';
/* Ekspor, impor, dan cadangan data. Semua berjalan di browser: berkas tidak diunggah ke mana pun. */
(() => {
  const LAST = 'planner.backup.last', DAYS_DUE = 7, MAX_BYTES = 8 * 1024 * 1024;
  const KEYS = { tasks: 'rencana.tasks.v1', plans: 'planner.plans.v1', routines: 'planner.routines.v1', deleted: 'my-planner.deleted.v1' };
  const isDate = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
  const readDel = () => { try { return JSON.parse(localStorage.getItem(KEYS.deleted) || '{}') || {}; } catch { return {}; } };
  const lastBackup = () => Number(localStorage.getItem(LAST)) || 0;
  const isDue = () => { const l = lastBackup(); return (tasks.length + plans.length) >= 5 && Date.now() - l > DAYS_DUE * 864e5; };
  const stamp = () => iso(new Date());
  let pending = null;                                      // isi berkas yang sudah divalidasi, menunggu pilihan gabung/timpa

  function download(name, text, type) {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
  function exportJSON() {
    const data = { app: 'planner', version: 2, exportedAt: new Date().toISOString(), counts: { tasks: tasks.length, plans: plans.length, routines: routines.length }, tasks, plans, routines };
    download(`planner-cadangan-${stamp()}.json`, JSON.stringify(data, null, 1), 'application/json');
    localStorage.setItem(LAST, String(Date.now())); badge(); draw(); toast('Cadangan diunduh');
  }
  function exportCSV() {
    const q = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const planName = id => (plans.find(p => p.id === id) || {}).title || '';
    const rows = [['tanggal', 'jam', 'shift', 'prioritas', 'judul', 'catatan', 'selesai', 'menit_fokus', 'target', 'kontribusi_target', 'estimasi_menit', 'label', 'subtugas', 'bersama']];
    for (const t of tasks.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.time || '').localeCompare(String(b.time || '')))) rows.push([t.date, t.time || '', taskShift(t), t.priority || 'Sedang', t.title, t.note || '', t.done ? 'ya' : 'tidak', t.focusMin || 0, planName(t.targetPlanId), t.targetPlanId ? (t.targetContribution || 1) : '', t.est || '', (t.tags || []).map(x => '#' + x).join(' '), Array.isArray(t.subs) && t.subs.length ? t.subs.filter(x => x.done).length + '/' + t.subs.length : '', t.shared ? 'ya' : '']);
    download(`planner-tugas-${stamp()}.csv`, '﻿' + rows.map(r => r.map(q).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
    toast('Tugas diekspor ke CSV');
  }

  /* ---------- Membaca dan memeriksa berkas ---------- */
  function validate(raw) {
    let d; try { d = JSON.parse(raw); } catch { throw new Error('Berkas bukan JSON yang valid.'); }
    if (!d || typeof d !== 'object' || (d.app && d.app !== 'planner')) throw new Error('Berkas ini bukan cadangan Planner.');
    const obj = x => x && typeof x === 'object' && !Array.isArray(x);
    const out = {
      tasks: (Array.isArray(d.tasks) ? d.tasks : []).filter(t => obj(t) && typeof t.id === 'string' && typeof t.title === 'string' && isDate(t.date)),
      plans: (Array.isArray(d.plans) ? d.plans : []).filter(p => obj(p) && typeof p.id === 'string' && ['year', 'month', 'week', 'day'].includes(p.periodType) && isDate(p.periodStart)),
      routines: (Array.isArray(d.routines) ? d.routines : []).filter(r => obj(r) && typeof r.id === 'string' && ['rule', 'template'].includes(r.kind))
    };
    if (!out.tasks.length && !out.plans.length && !out.routines.length) throw new Error('Berkas tidak berisi tugas, target, atau rutinitas.');
    out.exportedAt = d.exportedAt || '';
    return out;
  }
  function persistAll() {
    localStorage.setItem(KEYS.tasks, JSON.stringify(tasks)); localStorage.setItem(KEYS.plans, JSON.stringify(plans)); localStorage.setItem(KEYS.routines, JSON.stringify(routines));
    try { render(); } catch (e) { console.error(e); }
    try { window.renderPlans && window.renderPlans(); } catch (e) { console.error(e); }
    try { window.renderRoutines && window.renderRoutines(); } catch (e) { console.error(e); }
    window.PlannerSync?.changed();
  }
  function importMerge(inc) {
    const deleted = readDel(), now = Date.now(); let added = 0, updated = 0;
    const apply = (list, incoming, name) => {
      const byId = new Map(list.map(x => [x.id, x]));
      for (const it of incoming) {
        const cur = byId.get(it.id);
        if (!cur) { list.push({ ...it, updatedAt: now }); delete deleted[it.id]; added++; }
        else if ((Number(it.updatedAt) || 0) > (Number(cur.updatedAt) || 0)) { Object.assign(cur, it, { updatedAt: now }); updated++; }
      }
      return list;
    };
    tasks = apply(tasks, inc.tasks); plans = apply(plans, inc.plans); routines = apply(routines, inc.routines);
    localStorage.setItem(KEYS.deleted, JSON.stringify(deleted)); persistAll();
    return `${added} item ditambahkan, ${updated} diperbarui`;
  }
  function importReplace(inc) {
    const deleted = readDel(), now = Date.now();
    const keep = new Set([...inc.tasks, ...inc.plans, ...inc.routines].map(x => x.id));
    for (const x of [...tasks, ...plans, ...routines]) if (!keep.has(x.id)) deleted[x.id] = now;
    for (const id of keep) delete deleted[id];
    tasks = inc.tasks.map(x => ({ ...x, updatedAt: now })); plans = inc.plans.map(x => ({ ...x, updatedAt: now })); routines = inc.routines.map(x => ({ ...x, updatedAt: now }));
    localStorage.setItem(KEYS.deleted, JSON.stringify(deleted)); persistAll();
    return `data diganti dengan isi cadangan (${tasks.length} tugas, ${plans.length} target, ${routines.length} rutinitas)`;
  }

  /* ---------- Jendela ---------- */
  let bd = null;
  function draw() {
    if (!bd) return;
    const l = lastBackup(), when = l ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(l)) : 'belum pernah';
    const due = isDue();
    bd.innerHTML = `<section class="modal sync-modal bk-modal" role="dialog" aria-modal="true"><button class="sync-close" type="button" data-bk="close" aria-label="Tutup">×</button>
<h2 style="margin:0 30px 6px 0">Cadangan data</h2><p class="bk-sub">${tasks.length} tugas · ${plans.length} target · ${routines.length} rutinitas di perangkat ini.</p>
<div class="sync-state ${due ? '' : 'ok'}"><i></i>Cadangan terakhir: ${esc(when)}${due ? ' · sudah waktunya mencadangkan' : ''}</div>
<div class="bk-box"><b>Unduh cadangan</b><p>Satu berkas .json berisi semua tugas, target bertingkat, dan rutinitas. Simpan di Google Drive atau kirim ke dirimu sendiri.</p><button class="sync-primary" data-bk="json">⬇ Unduh cadangan (.json)</button></div>
<div class="bk-box"><b>Pulihkan dari berkas</b><p>Pilih berkas cadangan Planner (.json). Kamu akan melihat ringkasannya dulu sebelum apa pun diubah.</p><input type="file" id="bkFile" accept=".json,application/json" hidden><button class="sync-secondary" data-bk="pick">Pilih berkas cadangan…</button><div id="bkPreview"></div></div>
<div class="bk-box"><b>Ekspor tugas ke spreadsheet</b><p>Berkas .csv yang bisa dibuka di Excel atau Google Sheets, termasuk menit fokus tiap tugas.</p><button class="sync-secondary" data-bk="csv">⬇ Ekspor tugas (.csv)</button></div>
<p class="sync-foot">Berkas dibuat dan dibaca di perangkatmu; tidak diunggah ke server mana pun. Jika akun tersambung, data juga tersimpan otomatis di cloud.</p></section>`;
  }
  function preview(inc, name) {
    pending = inc;
    const el = bd.querySelector('#bkPreview');
    el.innerHTML = `<div class="bk-prev"><b>${esc(name)}</b><br>${inc.tasks.length} tugas · ${inc.plans.length} target · ${inc.routines.length} rutinitas${inc.exportedAt ? `<br><small>dibuat ${esc(new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeStyle: 'short' }).format(new Date(inc.exportedAt)))}</small>` : ''}</div><div class="sync-actions"><button class="sync-primary" data-bk="merge">Gabungkan</button><button class="sync-danger" data-bk="replace">Timpa semua</button></div><small class="bk-hint"><b>Gabungkan</b> menambahkan yang belum ada dan memakai versi terbaru bila sama (aman). <b>Timpa semua</b> mengganti seluruh data dengan isi berkas; yang tidak ada di berkas ikut terhapus.</small>`;
  }
  function open() {
    if (!bd) {
      bd = document.createElement('div'); bd.id = 'backupModal'; bd.className = 'modal-backdrop'; document.body.appendChild(bd);
      bd.addEventListener('click', async e => {
        if (e.target === bd) { bd.classList.remove('open'); return; }
        const b = e.target.closest('[data-bk]'); if (!b) return;
        const a = b.dataset.bk;
        if (a === 'close') bd.classList.remove('open');
        else if (a === 'json') exportJSON();
        else if (a === 'csv') exportCSV();
        else if (a === 'pick') bd.querySelector('#bkFile').click();
        else if (a === 'merge' && pending) { const r = importMerge(pending); pending = null; draw(); toast('Dipulihkan: ' + r); }
        else if (a === 'replace' && pending) { if (!confirm('Timpa SEMUA data dengan isi berkas? Tugas, target, dan rutinitas yang tidak ada di berkas akan terhapus (juga di perangkat lain yang tersinkron). Unduh cadangan dulu bila ragu.')) return; const r = importReplace(pending); pending = null; draw(); toast('Dipulihkan: ' + r); }
      });
      bd.addEventListener('change', async e => {
        if (e.target.id !== 'bkFile') return;
        const f = e.target.files && e.target.files[0]; if (!f) return;
        try { if (f.size > MAX_BYTES) throw new Error('Berkas terlalu besar (maksimal 8 MB).'); preview(validate(await f.text()), f.name); }
        catch (err) { pending = null; bd.querySelector('#bkPreview').innerHTML = `<div class="bk-prev bk-err">${esc(err.message)}</div>`; }
        e.target.value = '';
      });
      document.addEventListener('keydown', e => { if (e.key === 'Escape') bd.classList.remove('open'); });
    }
    pending = null; draw(); bd.classList.add('open');
  }

  /* ---------- Tombol di header ---------- */
  function badge() { const b = document.getElementById('backupBtn'); if (b) b.classList.toggle('due', isDue()); }
  const sync = document.getElementById('syncButton');
  if (sync && !document.getElementById('backupBtn')) {
    const b = document.createElement('button'); b.id = 'backupBtn'; b.type = 'button'; b.className = 'sync-button'; b.innerHTML = '<span aria-hidden="true">⬇</span><span class="bk-label">Cadangan</span>'; b.title = 'Cadangan dan ekspor data'; b.onclick = open;
    sync.parentNode.insertBefore(b, sync);
  }
  const st = document.createElement('style');
  st.textContent = '#backupBtn{margin-right:2px;position:relative}#backupBtn.due:after{content:"";position:absolute;top:-2px;right:-2px;width:9px;height:9px;border-radius:50%;background:#d49828;box-shadow:0 0 0 2px #0f1520}.bk-sub{font-size:13px;color:#b9ae94;margin:0 0 4px}.bk-box{border:1px solid #3b4b69;background:#0d131f;border-radius:12px;padding:14px;margin-top:12px}.bk-box b{color:#f4ecd8}.bk-box p{font-size:12px;color:#a3b0c6;margin:6px 0 11px;line-height:1.55}.bk-box button{width:100%}.bk-prev{margin:12px 0;padding:11px 12px;background:#131a29;border-radius:10px;font-size:13px;color:#e7dfca;overflow-wrap:anywhere}.bk-prev small{color:#a3b0c6}.bk-err{background:#3a2229;color:#ffb8c0}.bk-hint{display:block;margin-top:10px;color:#a3b0c6!important;line-height:1.5}@media(max-width:560px){.bk-label{display:none}#backupBtn{padding:7px 10px}}';
  document.head.appendChild(st);
  badge();
  window.PlannerBackup = { open };
})();
