'use strict';
/* Pelengkap tugas: estimasi durasi + beban harian, label + pencarian, subtugas, tugas terlambat, tugas bersama pasangan.
   Data tambahan disimpan langsung di objek tugas (est, tags, subs, shared, sharedFrom), jadi ikut sinkron dan cadangan. */
(() => {
  const $$ = (s, r = document) => r.querySelector(s);
  const form = $$('#taskForm'), mainCard = $$('.main-card'), side = $$('.side');
  if (!form || !mainCard || !side) return;

  const hasPartner = () => (((window.PLANNER_FIREBASE_CONFIG || {}).memberUids || []).length > 1);
  const partnerList = () => { try { return window.PlannerSync?.partnerTaskList?.() || []; } catch { return []; } };
  const fmtMin = m => { m = Math.round(m); if (m < 60) return m + ' mnt'; const h = Math.floor(m / 60), r = m % 60; return r ? `${h}j ${r}m` : `${h} jam`; };
  const clean = s => String(s || '').toLowerCase().replace(/[^\p{L}\d_-]/gu, '').slice(0, 20);
  const parseTags = v => { const out = []; for (const w of String(v || '').split(/[\s,]+/)) { const t = clean(w.replace(/^#/, '')); if (t && !out.includes(t) && out.length < 5) out.push(t); } return out; };

  /* ---------- Gaya ---------- */
  const st = document.createElement('style');
  st.textContent = `
.x-field textarea,.field textarea{width:100%;border:1px solid #2c3857;border-radius:9px;padding:11px 12px;background:#080b12;color:#f4ecd8;outline:none;font:inherit;resize:vertical;min-height:68px}
.field textarea:focus{border-color:#e3ae3a;box-shadow:0 0 0 3px #d4982833}
.x-check{display:flex;align-items:center;gap:9px;font-size:13px;color:#e7dfca;margin:2px 0 6px}.x-check input{width:17px;height:17px;accent-color:#d49828}
.x-meta{display:flex;flex-wrap:wrap;gap:6px;margin-top:6px;align-items:center}
.x-tag,.x-chip{font-size:11px;border-radius:99px;padding:3px 9px;border:1px solid #3a4a68;color:#bcc6da;background:#0e1420;cursor:default}
.x-tag{cursor:pointer;color:#e3ae3a;border-color:#5a4521;background:#1a150a}.x-tag:hover,.x-tag.on{background:#3a2d12;color:#f1c968}
.x-chip.gold{color:#f1c968;border-color:#7a5c22;background:#241c0c}.x-chip.ok{color:#8ee3b4;border-color:#2e5a46;background:#0f241b}
.x-join{border:1px solid #7a5c22;background:#241c0c;color:#f1c968;border-radius:99px;padding:3px 10px;font-size:11px;font-weight:700}
.x-subs{display:grid;gap:5px;margin-top:8px}.x-sub{display:flex;gap:8px;align-items:center;font-size:12.5px;color:#d9cfb7;cursor:pointer}.x-sub input{width:15px;height:15px;accent-color:#d49828}.x-sub.done span{text-decoration:line-through;color:#7d8aa5}
.x-subbar{height:3px;background:#1a2234;border-radius:3px;overflow:hidden;margin-top:6px}.x-subbar i{display:block;height:100%;background:linear-gradient(90deg,#9a6a14,#f1c968)}
.x-search{margin:0 0 6px}.x-search input{width:100%;border:1px solid #2a3550;background:#0e1420;color:#f4ecd8;border-radius:10px;padding:9px 12px;outline:none;font-size:13px}.x-search input:focus{border-color:#e3ae3a}
.x-tagbar{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.x-tagbar:empty{display:none}
.x-od{margin:0 0 14px;border:1px solid #6a3030;background:linear-gradient(140deg,#2a1618,#0e1018);border-radius:12px;padding:11px 13px}
.x-od-head{display:flex;gap:10px;justify-content:space-between;align-items:center;flex-wrap:wrap;font-size:13px;color:#ffb8a8}
.x-od-head span{display:flex;gap:6px;flex-wrap:wrap}.x-od button{border:1px solid #3d4d6b;background:#111826;color:#e7dfca;border-radius:8px;padding:5px 10px;font-size:12px}.x-od button.go{border-color:#7a5c22;background:#241c0c;color:#f1c968;font-weight:700}
.x-od-list{margin-top:10px;display:grid;gap:7px}.x-od-item{display:flex;gap:8px;align-items:center;justify-content:space-between;font-size:13px;color:#e7dfca;flex-wrap:wrap}.x-od-item small{color:#a9a08a}.x-od-item span{display:flex;gap:5px}
.x-load-bar{height:8px;background:#1a2234;border-radius:6px;overflow:hidden;margin:6px 0 4px}.x-load-bar i{display:block;height:100%;background:linear-gradient(90deg,#9a6a14,#e3ae3a)}.x-load-bar.over i{background:linear-gradient(90deg,#8a3030,#ff8a78)}
.x-load-days{display:grid;gap:5px;margin-top:10px;font-size:12px;color:#bcc6da}.x-load-days div{display:flex;justify-content:space-between;gap:8px}.x-load-days .over{color:#ffb8a8}.x-load-note{font-size:11.5px;color:#7d8aa5;margin-top:8px}
.x-cap{display:flex;gap:8px;align-items:center;margin-top:10px;font-size:12px;color:#7d8aa5}.x-cap input{width:56px;border:1px solid #2c3857;background:#080b12;color:#f4ecd8;border-radius:7px;padding:4px 6px}
`;
  document.head.appendChild(st);

  /* ---------- Form: kolom tambahan ---------- */
  const actions = form.querySelector('.form-actions');
  const extra = document.createElement('div');
  extra.id = 'xExtra';
  extra.innerHTML = `
<div class="field"><label for="xEst">Perkiraan durasi (menit) <span style="font-weight:400">(opsional)</span></label><input id="xEst" type="number" min="0" max="1440" step="5" placeholder="Contoh: 45"></div>
<div class="field"><label for="xTags">Label <span style="font-weight:400">(opsional)</span></label><input id="xTags" maxlength="90" placeholder="#kerja #rumah"></div>
<div class="field"><label for="xSubs">Subtugas <span style="font-weight:400">(satu per baris, opsional)</span></label><textarea id="xSubs" rows="3" maxlength="900" placeholder="Siapkan bahan&#10;Kirim undangan"></textarea></div>
${hasPartner() ? '<label class="x-check"><input id="xShared" type="checkbox"> 👥 Tugas bersama (pasangan bisa melihat dan ikut mengerjakan)</label>' : ''}`;
  form.insertBefore(extra, actions);

  let pending = null;
  const readExtra = () => {
    const est = Math.max(0, Math.min(1440, Math.round(Number($$('#xEst').value) || 0)));
    const tags = parseTags($$('#xTags').value);
    const lines = $$('#xSubs').value.split(/\r?\n/).map(x => x.trim().replace(/^[-*•\d.)\s]+(?=\S)/, '').slice(0, 80)).filter(Boolean).slice(0, 20);
    return { est, tags, lines, shared: !!$$('#xShared')?.checked };
  };
  const _submit = form.onsubmit;
  form.onsubmit = e => {
    pending = { ...readExtra(), editId: (typeof editingTaskId !== 'undefined' ? editingTaskId : null) };
    setTimeout(() => { pending = null; }, 0);
    return _submit.call(form, e);
  };
  const applyExtra = p => {
    const t = p.editId ? tasks.find(x => x.id === p.editId) : tasks[tasks.length - 1];
    if (!t || (!p.editId && Date.now() - (t.updatedAt || 0) > 5000)) return;
    const oldDone = new Map((Array.isArray(t.subs) ? t.subs : []).map(s => [s.t, !!s.done]));
    if (p.est) t.est = p.est; else delete t.est;
    if (p.tags.length) t.tags = p.tags; else delete t.tags;
    if (p.lines.length) t.subs = p.lines.map(x => ({ t: x, done: oldDone.get(x) || false })); else delete t.subs;
    if (hasPartner()) { if (p.shared) t.shared = true; else delete t.shared; }
    t.updatedAt = Date.now();
  };
  const _save = save;
  save = function () { if (pending) { const p = pending; pending = null; try { applyExtra(p); } catch (e) { console.error(e); } } return _save.apply(this, arguments); };

  document.addEventListener('click', e => {
    const b = e.target.closest('[data-edit]'); if (!b) return;
    const t = tasks.find(x => x.id === b.dataset.edit); if (!t) return;
    $$('#xEst').value = t.est || ''; $$('#xTags').value = (t.tags || []).map(x => '#' + x).join(' ');
    $$('#xSubs').value = (t.subs || []).map(s => s.t).join('\n'); if ($$('#xShared')) $$('#xShared').checked = !!t.shared;
  });

  /* ---------- Tampilan tugas ---------- */
  const subStat = t => { const s = Array.isArray(t.subs) ? t.subs : []; return { n: s.length, d: s.filter(x => x.done).length }; };
  const _taskHTML = taskHTML;
  taskHTML = function (t) {
    const html = _taskHTML(t);
    try {
      const chips = [];
      (t.tags || []).forEach(g => chips.push(`<span class="x-tag" data-xtag="${esc(g)}">#${esc(g)}</span>`));
      if (t.est) chips.push(`<span class="x-chip">⏳ ${fmtMin(t.est)}</span>`);
      const ss = subStat(t); if (ss.n) chips.push(`<span class="x-chip ${ss.d === ss.n ? 'ok' : ''}">☑ ${ss.d}/${ss.n}</span>`);
      if (t.shared) {
        let label = '👥 bersama', cls = 'gold';
        if (t.__p) {
          const mine = tasks.find(x => x.sharedFrom === t.id);
          if (mine) { label = '👥 sudah kamu ikuti'; cls = 'ok'; }
          else chips.push(`<button type="button" class="x-join" data-join="${esc(t.id)}">＋ Ikut kerjakan</button>`);
          chips.unshift(`<span class="x-chip ${cls}">${label}</span>`);
        } else {
          const copy = partnerList().find(x => x.sharedFrom === t.id);
          if (copy) { label = `👥 ${esc(String(copy.__name || 'pasangan'))}: ${copy.done ? 'sudah selesai' : 'ikut mengerjakan'}`; cls = copy.done ? 'ok' : 'gold'; }
          chips.unshift(`<span class="x-chip ${cls}">${label}</span>`);
        }
      } else if (t.sharedFrom) {
        const src = partnerList().find(x => x.id === t.sharedFrom);
        chips.unshift(`<span class="x-chip gold">👥 dari ${esc(String((src && src.__name) || t.sharedFromName || 'pasangan'))}${src ? (src.done ? ' · mereka selesai' : '') : ''}</span>`);
      }
      let extra = chips.length ? `<div class="x-meta">${chips.join('')}</div>` : '';
      if (ss.n) {
        extra += `<div class="x-subbar"><i style="width:${Math.round(ss.d / ss.n * 100)}%"></i></div><div class="x-subs">${t.subs.map((s, i) => `<label class="x-sub ${s.done ? 'done' : ''}"><input type="checkbox" data-sub="${esc(t.id)}|${i}" ${s.done ? 'checked' : ''} ${t.__p ? 'disabled' : ''}><span>${esc(s.t)}</span></label>`).join('')}</div>`;
      }
      if (!extra) return html;
      const i = html.indexOf('class="task-title"'), j = i < 0 ? -1 : html.indexOf('</div>', i);
      return j < 0 ? html : html.slice(0, j + 6) + extra + html.slice(j + 6);
    } catch (e) { console.error(e); return html; }
  };

  document.addEventListener('change', e => {
    const c = e.target.closest('[data-sub]'); if (!c) return;
    const [id, idx] = c.dataset.sub.split('|'), t = tasks.find(x => x.id === id), i = Number(idx);
    if (!t || !Array.isArray(t.subs) || !t.subs[i]) return;
    t.subs[i].done = c.checked; t.updatedAt = Date.now();
    const s = subStat(t);
    if (s.d === s.n && !t.done) { t.done = true; toast('Semua subtugas selesai · tugas ditandai selesai'); }
    else if (s.d < s.n && t.done) { t.done = false; }
    save();
  });

  document.addEventListener('click', e => {
    const j = e.target.closest('[data-join]'); if (!j) return;
    const src = partnerList().find(x => x.id === j.dataset.join); if (!src) return;
    if (tasks.some(x => x.sharedFrom === src.id)) { toast('Sudah ada di agendamu'); return; }
    tasks.push({
      id: crypto.randomUUID(), title: src.title, note: src.note || '', date: src.date, time: src.time || '', endTime: src.endTime || '', shift: src.shift || shiftForTime(src.time) || 'Pagi',
      priority: src.priority || 'Sedang', done: false, updatedAt: Date.now(), shared: true, sharedFrom: src.id, sharedFromName: String(src.__name || 'pasangan'),
      ...(src.est ? { est: src.est } : {}), ...(Array.isArray(src.tags) && src.tags.length ? { tags: src.tags.slice() } : {}),
      ...(Array.isArray(src.subs) && src.subs.length ? { subs: src.subs.map(s => ({ t: s.t, done: false })) } : {})
    });
    save(); toast('Ditambahkan ke agendamu');
  });

  /* Progres hari ini ikut menghitung subtugas */
  const _render = render;
  render = function () {
    _render();
    try { afterRender(); } catch (e) { console.error('Tambahan gagal', e); }
  };

  /* ---------- Cari + label ---------- */
  const filters = $$('.filters');
  const sbox = document.createElement('div');
  sbox.className = 'x-search';
  sbox.innerHTML = '<input id="xSearch" type="search" placeholder="Cari tugas di semua tanggal…" aria-label="Cari tugas"><div class="x-tagbar" id="xTagBar"></div>';
  filters.parentNode.insertBefore(sbox, filters);
  let xq = '', xtag = '', timer = null;
  $$('#xSearch').addEventListener('input', e => { clearTimeout(timer); timer = setTimeout(() => { xq = e.target.value.trim().toLowerCase(); render(); }, 120); });
  document.addEventListener('click', e => { const g = e.target.closest('[data-xtag]'); if (!g) return; xtag = xtag === g.dataset.xtag ? '' : g.dataset.xtag; render(); });
  const _base = base;
  base = function () {
    if (!xq && !xtag) return _base();
    const all = window.PlannerSync?.scopeTasks ? window.PlannerSync.scopeTasks(tasks) : tasks;
    return all.filter(t => {
      if (xtag && !(t.tags || []).includes(xtag)) return false;
      if (!xq) return true;
      const hay = [t.title, t.note, (t.tags || []).join(' '), (t.subs || []).map(s => s.t).join(' ')].join(' ').toLowerCase();
      return xq.split(/\s+/).every(w => hay.includes(w));
    });
  };

  /* ---------- Kapasitas & beban harian ---------- */
  const CAP_KEY = 'planner.kapasitas.v1';
  const getCap = () => { try { const v = Number(localStorage.getItem(CAP_KEY)); return v > 0 ? v : 480; } catch { return 480; } };
  const estOf = t => { if (Number(t.est) > 0) return Number(t.est); if (t.time && t.endTime) { const [a, b] = t.time.split(':').map(Number), [c, d] = t.endTime.split(':').map(Number); return Math.max(0, (c * 60 + d) - (a * 60 + b)); } return 0; };
  const card = (id, before) => { let c = document.getElementById(id); if (!c) { c = document.createElement('section'); c.id = id; c.className = 'side-card'; const ref = before ? side.querySelector(before) : null; side.insertBefore(c, ref || null); } return c; };
  window.PlannerTaskExtra = { estOf, fmtMin, card };

  function drawLoad() {
    const c = card('xLoad', '.focus-card'), cap = getCap();
    const dayMin = ds => { const list = tasks.filter(t => t.date === ds); return { m: list.reduce((n, t) => n + estOf(t), 0), none: list.filter(t => !estOf(t)).length, n: list.length }; };
    const td = dayMin(todayISO), pct = Math.min(100, Math.round(td.m / cap * 100)), over = td.m > cap;
    let rows = '';
    for (let i = 1; i <= 6; i++) { const ds = iso(new Date(today.getTime() + i * 864e5)), d = dayMin(ds); if (!d.n) continue; const o = d.m > cap; rows += `<div class="${o ? 'over' : ''}"><span>${fmt(new Date(ds + 'T12:00:00'), { weekday: 'short', day: 'numeric' })}</span><b>${d.m ? fmtMin(d.m) : '—'}${o ? ' ⚠' : ''}</b></div>`; }
    c.innerHTML = `<h3 class="side-title">Beban harian</h3><div style="display:flex;justify-content:space-between;font-size:13px;color:#e7dfca"><b>${td.m ? fmtMin(td.m) : 'Belum ada estimasi'}</b><span style="color:#7d8aa5">dari ${fmtMin(cap)}</span></div><div class="x-load-bar ${over ? 'over' : ''}"><i style="width:${pct}%"></i></div>`
      + (over ? `<div class="x-load-note" style="color:#ffb8a8">Hari ini melebihi kapasitasmu ${fmtMin(td.m - cap)}. Pertimbangkan memindahkan satu tugas.</div>` : '')
      + (td.n && td.none ? `<div class="x-load-note">${td.none} tugas hari ini belum punya estimasi.</div>` : '')
      + (rows ? `<div class="x-load-days">${rows}</div>` : '')
      + `<div class="x-cap"><label for="xCap">Kapasitas/hari</label><input id="xCap" type="number" min="1" max="24" step="0.5" value="${+(cap / 60).toFixed(1)}"> jam</div>`;
  }
  document.addEventListener('change', e => { if (e.target.id !== 'xCap') return; const h = Number(e.target.value); if (h > 0 && h <= 24) { try { localStorage.setItem(CAP_KEY, String(Math.round(h * 60))); } catch {} drawLoad(); } });

  /* ---------- Tugas terlambat ---------- */
  const od = document.createElement('div'); od.id = 'xOverdue'; mainCard.insertBefore(od, $$('.quick-add') ? $$('.quick-add').nextSibling : $$('.tabs-row'));
  let odOpen = false;
  const moveTask = (t, ds) => { t.date = ds; t.updatedAt = Date.now(); if (t.targetPlanId) { t.targetPlanId = null; delete t.targetContribution; } };
  function drawOverdue() {
    const late = tasks.filter(t => !t.done && t.date < todayISO).sort((a, b) => a.date.localeCompare(b.date));
    if (!late.length) { od.innerHTML = ''; return; }
    const lab = d => fmt(new Date(d + 'T12:00:00'), { weekday: 'short', day: 'numeric', month: 'short' });
    od.innerHTML = `<div class="x-od"><div class="x-od-head"><b>⚠ ${late.length} tugas terlambat</b><span><button type="button" class="go" data-od="today">Pindah semua ke hari ini</button><button type="button" data-od="tomorrow">Ke besok</button><button type="button" data-od="toggle">${odOpen ? 'Tutup' : 'Tinjau'}</button></span></div>`
      + (odOpen ? `<div class="x-od-list">${late.slice(0, 40).map(t => `<div class="x-od-item"><span style="display:block"><b>${esc(t.title)}</b> <small>· ${lab(t.date)}</small></span><span><button type="button" data-od1="today|${esc(t.id)}">Hari ini</button><button type="button" data-od1="tomorrow|${esc(t.id)}">Besok</button><button type="button" data-od1="done|${esc(t.id)}">✓ Selesai</button></span></div>`).join('')}</div>` : '') + '</div>';
  }
  od.addEventListener('click', e => {
    const a = e.target.closest('[data-od]'), one = e.target.closest('[data-od1]');
    const tom = iso(new Date(today.getTime() + 864e5));
    if (a) {
      if (a.dataset.od === 'toggle') { odOpen = !odOpen; drawOverdue(); return; }
      const ds = a.dataset.od === 'today' ? todayISO : tom, late = tasks.filter(t => !t.done && t.date < todayISO);
      late.forEach(t => moveTask(t, ds)); save(); toast(`${late.length} tugas dipindah ke ${a.dataset.od === 'today' ? 'hari ini' : 'besok'}`);
    } else if (one) {
      const [how, id] = one.dataset.od1.split('|'), t = tasks.find(x => x.id === id); if (!t) return;
      if (how === 'done') { t.done = true; t.updatedAt = Date.now(); } else moveTask(t, how === 'today' ? todayISO : tom);
      save();
    }
  });

  function afterRender() {
    // progres hari ini: subtugas dihitung pecahan
    const day = tasks.filter(t => t.date === todayISO);
    if (day.length) {
      const units = day.reduce((n, t) => n + (t.done ? 1 : (Array.isArray(t.subs) && t.subs.length ? subStat(t).d / t.subs.length : 0)), 0), p = Math.round(units / day.length * 100);
      $$('#percent').textContent = p + '%'; $$('#ring').style.setProperty('--progress', p + '%'); $$('#progressBar').style.width = p + '%';
    }
    if (xq || xtag) $$('#listLabel').textContent = 'HASIL PENCARIAN' + (xtag ? ' · #' + xtag : '');
    const counts = new Map(); tasks.forEach(t => (t.tags || []).forEach(g => counts.set(g, (counts.get(g) || 0) + 1)));
    $$('#xTagBar').innerHTML = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([g, n]) => `<span class="x-tag ${g === xtag ? 'on' : ''}" data-xtag="${esc(g)}">#${esc(g)} <small>${n}</small></span>`).join('');
    drawOverdue(); drawLoad();
  }
  render();
})();
