'use strict';
/* Kebiasaan: kuota harian target, streak + kalender panas, dan refleksi harian.
   Refleksi disimpan sebagai item { kind:'reflection' } di koleksi "routines", jadi ikut sinkron dan cadangan tanpa mengubah Firestore. */
(() => {
  const side = document.querySelector('.side');
  if (!side) return;
  const focusCard = side.querySelector('.focus-card');
  const mk = (id, beforeId) => { let c = document.getElementById(id); if (!c) { c = document.createElement('section'); c.id = id; c.className = 'side-card'; const ref = (beforeId && document.getElementById(beforeId)) || focusCard; side.insertBefore(c, ref || null); } return c; };
  const addDays = (ds, n) => iso(new Date(new Date(ds + 'T12:00:00').getTime() + n * 864e5));
  const dayDiff = (a, b) => Math.round((new Date(b + 'T12:00:00') - new Date(a + 'T12:00:00')) / 864e5);
  const lbl = (ds, o) => fmt(new Date(ds + 'T12:00:00'), o || { weekday: 'long', day: 'numeric', month: 'short' });

  const st = document.createElement('style');
  st.textContent = `
.q-item{margin-top:13px}.q-item:first-of-type{margin-top:0}.q-top{display:flex;justify-content:space-between;gap:8px;font-size:13px;font-weight:600;color:#f4ecd8}.q-top b{color:#f1c968;white-space:nowrap}
.q-sub{font-size:12px;color:#a9b3c8;margin-top:5px;line-height:1.5}.q-ok{color:#f1c968}.q-sub .ok{color:#8ee3b4}
.s-row{display:flex;gap:12px;align-items:flex-end}.s-big{font:800 34px Manrope,sans-serif;color:#f1c968;line-height:1}.s-cap{font-size:12px;color:#a9b3c8;line-height:1.4}.s-sub{font-size:12px;color:#7d8aa5;margin-top:10px;line-height:1.5}
.heat{display:grid;grid-template-columns:repeat(15,1fr);grid-template-rows:repeat(7,auto);grid-auto-flow:column;gap:3px;margin-top:14px}
.heat i{aspect-ratio:1;border-radius:3px;background:#0f1522;border:1px solid #1c2640;display:block}
.heat i.z{background:#14192a;border-color:#3a2d3a}.heat i.l1{background:#4a3a14;border-color:#4a3a14}.heat i.l2{background:#7a5c1c;border-color:#7a5c1c}.heat i.l3{background:#b88820;border-color:#b88820}.heat i.l4{background:#f1c968;border-color:#f1c968}.heat i.f{background:transparent;border-color:transparent}.heat i.now{outline:1.5px solid #f4ecd8;outline-offset:1px}
.heat-leg{display:flex;gap:4px;align-items:center;justify-content:flex-end;font-size:10.5px;color:#7d8aa5;margin-top:8px}.heat-leg i{width:10px;height:10px;border-radius:2px;display:inline-block}
.r-mood{display:flex;gap:8px;margin:0 0 10px}.r-mood button{flex:1;border:1px solid #2c3857;background:#0c111c;border-radius:10px;font-size:20px;padding:6px 0;opacity:.75}.r-mood button.on{border-color:#e3ae3a;background:#2a2212;opacity:1;box-shadow:inset 0 0 0 1px #7a5c22}
#rText{width:100%;border:1px solid #2c3857;background:#080b12;color:#f4ecd8;border-radius:10px;padding:10px 11px;font:inherit;font-size:13px;resize:vertical;min-height:74px;outline:none}#rText:focus{border-color:#e3ae3a;box-shadow:0 0 0 3px #d4982833}
.r-note{font-size:11.5px;color:#7d8aa5;margin-top:7px}.r-hist{margin-top:11px;font-size:12.5px;color:#cfc6af}.r-hist summary{cursor:pointer;color:#e3ae3a}.r-hist div{margin-top:8px;line-height:1.5}.r-hist small{color:#7d8aa5}
.r-nudge{border-color:#7a5c22!important;box-shadow:0 0 0 1px #7a5c2244,var(--shadow)}
`;
  document.head.appendChild(st);

  /* ---------- Kuota harian target ---------- */
  function drawQuota() {
    const c = mk('kQuota', 'xLoad');
    const act = plans.filter(p => p && p.periodStart && Number(p.target) > 0 && p.periodStart <= todayISO && todayISO <= planEnd(p));
    if (!act.length) { c.innerHTML = ''; c.hidden = true; return; }
    const byId = new Map(plans.map(p => [p.id, p])), rootOf = p => { let x = p, n = 0; while (x.parentId && byId.has(x.parentId) && n++ < 12) x = byId.get(x.parentId); return x.id; };
    const groups = new Map(); act.forEach(p => { const k = rootOf(p); (groups.get(k) || groups.set(k, []).get(k)).push(p); });
    const cm = window.PlannerCarry.compute(plans, tasks), ord = { day: 0, week: 1, month: 2, year: 3 };
    let html = '';
    for (const list of groups.values()) {
      list.sort((a, b) => ord[a.periodType] - ord[b.periodType]);
      const p = list[0], unit = esc(p.unit);
      if (p.periodType === 'day') {
        const k = cm.get(p.id) || { own: 0, cin: 0, credited: 0, cout: 0, from: '' }, target = Number(p.target), need = Math.max(0, target - k.credited);
        let sub;
        if (k.cin >= target) sub = `<span class="ok">✓ Terpenuhi dari kelebihan${k.from ? ' ' + esc(lbl(k.from)) : ' hari sebelumnya'}</span>${k.cout > 0 ? ` · ${fmtN(k.cout)} ${unit} dibawa ke depan` : ''}`;
        else if (need === 0) sub = `<span class="ok">✓ Selesai hari ini</span>${k.cout > 0 ? ` · kelebihan ${fmtN(k.cout)} ${unit} dibawa ke depan` : ''}`;
        else sub = `${fmtN(k.own)} dikerjakan${k.cin > 0 ? ` + ${fmtN(k.cin)} dari kelebihan` : ''} dari target ${fmtN(target)} ${unit}`;
        html += `<div class="q-item"><div class="q-top"><span>${esc(p.title)}</span><b>${need > 0 ? 'sisa ' + fmtN(need) + ' ' + unit : '✓'}</b></div><div class="q-sub">${sub}</div></div>`;
      } else {
        const have = pAmount(p), rest = Math.max(0, Number(p.target) - have), days = Math.max(1, dayDiff(todayISO, planEnd(p)) + 1);
        const sub = rest <= 0 ? '<span class="ok">✓ Target tercapai</span>' : `Sisa ${fmtN(rest)} ${unit} untuk ${days} hari lagi (${pType(p.periodType).toLowerCase()})`;
        html += `<div class="q-item"><div class="q-top"><span>${esc(p.title)}</span><b>${rest <= 0 ? '✓' : '≈ ' + fmtN(Math.ceil(rest / days * 10) / 10) + ' ' + unit + '/hari'}</b></div><div class="q-sub">${sub}</div></div>`;
      }
    }
    c.hidden = false;
    c.innerHTML = `<h3 class="side-title">Kuota hari ini</h3>${html}<div class="q-sub" style="margin-top:12px;color:#7d8aa5">Kelebihan hari sebelumnya sudah diperhitungkan.</div>`;
  }

  /* ---------- Streak + kalender panas ---------- */
  const stats = () => { const m = new Map(); for (const t of tasks) { if (!t || !t.date) continue; const d = m.get(t.date) || { n: 0, d: 0 }; d.n++; if (t.done) d.d++; m.set(t.date, d); } return m; };
  function runs(metOf, dates) {
    let best = 0, run = 0, met = 0;
    for (const d of dates) {
      if (d > todayISO) break;
      const r = metOf(d);
      if (r === true) { run++; met++; best = Math.max(best, run); } else if (r === false && d !== todayISO) run = 0;
    }
    return { cur: run, best, met };
  }
  function streak() {
    const m = stats(); if (!m.size) return { saat_ini: 0, terbaik: 0, hari_tuntas: 0 };
    const dates = [...m.keys()].sort(), r = runs(d => { const s = m.get(d); return s.d === s.n; }, dates);
    return { saat_ini: r.cur, terbaik: r.best, hari_tuntas: r.met };
  }
  function targetStreak() {
    const dayPlans = plans.filter(p => p && p.periodType === 'day' && Number(p.target) > 0 && p.periodStart);
    if (!dayPlans.length) return null;
    const cm = window.PlannerCarry.compute(plans, tasks), by = new Map();
    for (const p of dayPlans) { const k = cm.get(p.id), ok = !!k && k.credited >= Number(p.target) - 1e-9; by.set(p.periodStart, (by.has(p.periodStart) ? by.get(p.periodStart) : true) && ok); }
    return runs(d => by.has(d) ? by.get(d) : null, [...by.keys()].sort());
  }
  function drawStreak() {
    const c = mk('kStreak'), m = stats(), s = streak(), ts = targetStreak();
    const monday = new Date(today); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7) - 14 * 7);
    let cells = '';
    for (let w = 0; w < 15; w++) for (let r = 0; r < 7; r++) {
      const d = new Date(monday); d.setDate(monday.getDate() + w * 7 + r); const ds = iso(d), x = m.get(ds);
      let cls = 'e', tip = lbl(ds, { day: 'numeric', month: 'short' }) + ': tidak ada tugas';
      if (ds > todayISO) { cls = x ? 'l1' : 'f'; tip = lbl(ds, { day: 'numeric', month: 'short' }) + (x ? `: ${x.n} tugas terjadwal` : ''); }
      else if (x) { cls = x.d === 0 ? 'z' : x.d >= 6 ? 'l4' : x.d >= 4 ? 'l3' : x.d >= 2 ? 'l2' : 'l1'; tip = `${lbl(ds, { day: 'numeric', month: 'short' })}: ${x.d}/${x.n} selesai`; }
      cells += `<i class="${cls}${ds === todayISO ? ' now' : ''}" title="${esc(tip)}"></i>`;
    }
    c.innerHTML = `<h3 class="side-title">Streak</h3><div class="s-row"><div class="s-big">🔥 ${s.saat_ini}</div><div class="s-cap">hari berturut-turut<br>semua tugas selesai</div></div>`
      + `<div class="s-sub">Terbaik ${s.terbaik} hari · ${s.hari_tuntas} hari tuntas${ts ? `<br>Target harian terpenuhi: ${ts.cur} hari berturut-turut (terbaik ${ts.best})` : ''}</div>`
      + `<div class="heat" aria-label="Kalender aktivitas 15 pekan terakhir">${cells}</div><div class="heat-leg">sedikit <i style="background:#4a3a14"></i><i style="background:#7a5c1c"></i><i style="background:#b88820"></i><i style="background:#f1c968"></i> banyak</div>`
      + `<div class="s-sub">Hari tanpa tugas tidak memutus streak. Hari ini belum memutus streak sebelum hari berakhir.</div>`;
  }

  /* ---------- Refleksi harian ---------- */
  const MOODS = [[1, '😞', 'berat'], [2, '😐', 'biasa'], [3, '🙂', 'baik'], [4, '😄', 'sangat baik']];
  const refs = () => routines.filter(r => r && r.kind === 'reflection');
  const getRef = ds => routines.find(r => r && r.id === 'ref-' + ds);
  function saveRef(ds, mood, text) {
    const id = 'ref-' + ds; text = String(text || '').trim().slice(0, 400);
    const r = getRef(ds);
    if (!text && !mood) { if (r) { routines = routines.filter(x => x.id !== id); window.PlannerSync?.remove(id); } }
    else if (r) { r.mood = mood || 0; r.text = text; r.updatedAt = Date.now(); }
    else routines.push({ id, kind: 'reflection', date: ds, mood: mood || 0, text, updatedAt: Date.now() });
    try { localStorage.setItem('planner.routines.v1', JSON.stringify(routines)); } catch { /* penyimpanan penuh */ }
    window.PlannerSync?.changed();
  }
  let rMood = 0, rBuilt = false, rTimer = null;
  function drawReflection() {
    const c = mk('kRefleksi'), late = new Date().getHours() >= 18, cur = getRef(todayISO);
    c.classList.toggle('r-nudge', late && !(cur && (cur.text || cur.mood)));
    if (!rBuilt) {
      rBuilt = true;
      c.innerHTML = `<h3 class="side-title">Refleksi hari ini</h3><div class="r-mood" id="rMood">${MOODS.map(([v, e, n]) => `<button type="button" data-mood="${v}" title="${n}" aria-label="${n}">${e}</button>`).join('')}</div><textarea id="rText" maxlength="400" placeholder="Apa yang berjalan baik hari ini? Apa yang mau diperbaiki besok?"></textarea><div class="r-note" id="rNote"></div><details class="r-hist" id="rHist"><summary>Riwayat refleksi</summary><div id="rHistBody"></div></details>`;
      const commit = () => saveRef(todayISO, rMood, c.querySelector('#rText').value);
      c.querySelector('#rMood').addEventListener('click', e => { const b = e.target.closest('[data-mood]'); if (!b) return; rMood = rMood === +b.dataset.mood ? 0 : +b.dataset.mood; c.querySelectorAll('[data-mood]').forEach(x => x.classList.toggle('on', +x.dataset.mood === rMood)); commit(); drawReflection(); });
      c.querySelector('#rText').addEventListener('input', () => { clearTimeout(rTimer); rTimer = setTimeout(() => { commit(); histBody(); }, 700); });
      c.querySelector('#rText').addEventListener('blur', () => { clearTimeout(rTimer); commit(); });
    }
    const ta = c.querySelector('#rText');
    if (document.activeElement !== ta) { ta.value = (cur && cur.text) || ''; rMood = (cur && cur.mood) || 0; }
    c.querySelectorAll('[data-mood]').forEach(x => x.classList.toggle('on', +x.dataset.mood === rMood));
    c.querySelector('#rNote').textContent = late && !(cur && (cur.text || cur.mood)) ? 'Sudah malam. Tulis satu atau dua kalimat, AI memakainya di review mingguan.' : 'Tersimpan otomatis. AI memakainya di review mingguan.';
    histBody();
  }
  function histBody() {
    const el = document.getElementById('rHistBody'); if (!el) return;
    const list = refs().filter(r => r.date !== todayISO && (r.text || r.mood)).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
    el.innerHTML = list.length ? list.map(r => `<div><small>${esc(lbl(r.date, { weekday: 'short', day: 'numeric', month: 'short' }))}</small> ${(MOODS.find(m => m[0] === r.mood) || ['', ''])[1]} ${esc(r.text || '')}</div>`).join('') : '<div><small>Belum ada refleksi sebelumnya.</small></div>';
  }

  window.PlannerHabit = {
    streak,
    reflections: (from, to) => refs().filter(r => r.date >= from && r.date <= to && (r.text || r.mood)).sort((a, b) => a.date.localeCompare(b.date)).slice(-14)
      .map(r => ({ tanggal: r.date, suasana: (MOODS.find(m => m[0] === r.mood) || [0, 0, undefined])[2], catatan: String(r.text || '').slice(0, 240) }))
  };

  const _render = render;
  render = function () { _render(); try { drawQuota(); drawStreak(); drawReflection(); } catch (e) { console.error('Kebiasaan gagal', e); } };
  const _rr = window.renderRoutines; if (_rr) window.renderRoutines = function () { _rr.apply(this, arguments); try { drawReflection(); } catch (e) { console.error(e); } };
  render();
})();
