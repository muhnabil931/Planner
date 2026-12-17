'use strict';
/* Analisis AI untuk Planner.
   - Ringkasan angka dihitung langsung di browser (tanpa AI), jadi selalu tersedia.
   - Narasi analisis dibuat oleh AI lewat Cloudflare Worker (/ai/analyze). Kunci API hanya ada di Worker, tidak pernah di browser.
   - Yang dikirim ke AI: judul & catatan singkat tugas, tanggal/jam, status selesai, serta angka target. Tidak ada email/kata sandi. */
(() => {
  const CACHE_KEY = 'planner.ai.last.v1';
  const RANGES = {
    last7: { label: '7 hari terakhir', from: -6, to: 0 },
    last30: { label: '30 hari terakhir', from: -29, to: 0 },
    next7: { label: 'Hari ini + 7 hari ke depan', from: 0, to: 7 }
  };
  const root = document.getElementById('aiMode');
  if (!root) return;

  const off = n => iso(new Date(today.getTime() + n * 864e5));
  const workerUrl = () => String((window.PLANNER_FIREBASE_CONFIG || {}).gcalWorkerUrl || '').trim().replace(/\/+$/, '');
  const readCache = () => { try { return JSON.parse(localStorage.getItem(CACHE_KEY)) || {}; } catch { return {}; } };
  const writeCache = v => { try { localStorage.setItem(CACHE_KEY, JSON.stringify(v)); } catch { /* penyimpanan penuh */ } };
  let range = 'last7', busy = false;

  /* ---------- Pengumpulan data ---------- */
  function collect(rangeKey) {
    const r = RANGES[rangeKey], from = off(r.from), to = off(r.to);
    const own = tasks.filter(t => t && t.date);
    const inRange = own.filter(t => t.date >= from && t.date <= to);
    const done = inRange.filter(t => t.done);
    const overdue = own.filter(t => !t.done && t.date < todayISO);
    const perShift = {};
    for (const s of shiftOrder) {
      const g = inRange.filter(t => taskShift(t) === s);
      perShift[s] = { total: g.length, selesai: g.filter(t => t.done).length };
    }
    const perDay = {};
    for (const t of inRange) { const d = perDay[t.date] || (perDay[t.date] = { total: 0, selesai: 0 }); d.total++; if (t.done) d.selesai++; }
    const logs = own.flatMap(t => (Array.isArray(t.focusLog) ? t.focusLog : []).filter(l => l && l.d >= from && l.d <= to).map(l => ({ t, d: l.d, m: Number(l.m) || 0 })));
    for (const l of logs) { const d = perDay[l.d] || (perDay[l.d] = { total: 0, selesai: 0 }); d.fokus_menit = (d.fokus_menit || 0) + l.m; }
    const byTask = new Map(); for (const l of logs) byTask.set(l.t.title, (byTask.get(l.t.title) || 0) + l.m);
    const fokus = { total_menit: logs.reduce((n, l) => n + l.m, 0), tugas_teratas: [...byTask.entries()].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([judul, menit]) => ({ judul: String(judul).slice(0, 60), menit })) };
    const rec = inRange.filter(t => t.recId), tugas_berulang = { total: rec.length, selesai: rec.filter(t => t.done).length };
    const planName = id => { const p = plans.find(x => x.id === id); return p ? p.title : ''; };
    const taskRows = inRange.slice().sort((a, b) => a.date.localeCompare(b.date) || String(a.time || '').localeCompare(String(b.time || ''))).slice(0, 80)
      .map(t => ({ tanggal: t.date, jam: t.time || '', shift: taskShift(t), judul: String(t.title || '').slice(0, 80), prioritas: t.priority || 'Sedang', selesai: !!t.done, target: t.targetPlanId ? planName(t.targetPlanId) : '', fokus_menit: t.focusMin || undefined, estimasi_menit: t.est || undefined, label: Array.isArray(t.tags) && t.tags.length ? t.tags.join(',') : undefined, subtugas: Array.isArray(t.subs) && t.subs.length ? t.subs.filter(x => x.done).length + '/' + t.subs.length : undefined, bersama: t.shared || undefined }));
    const planRows = plans.filter(p => p && p.periodStart && p.target > 0).filter(p => {
      const s = p.periodStart, e = planEnd(p);
      return p.periodType === 'day' ? (s >= from && s <= to) : (s <= to && e >= from);
    }).sort((a, b) => ({ year: 0, month: 1, week: 2, day: 3 })[a.periodType] - ({ year: 0, month: 1, week: 2, day: 3 })[b.periodType] || a.periodStart.localeCompare(b.periodStart)).slice(0, 60)
      .map(p => {
        const c = p.periodType === 'day' ? carryMap().get(p.id) : null, pace = paceInfo(p);
        const row = { jenis: pType(p.periodType), judul: String(p.title || '').slice(0, 80), mulai: p.periodStart, target: p.target, satuan: p.unit, capaian: Number(pAmount(p).toFixed(2)), persen: Math.round(pPct(p)), status: pace.text };
        if (c) { row.capaian_sendiri = Number(c.own.toFixed(2)); if (c.used > 0) row.ditutup_dari_kelebihan = Number(c.used.toFixed(2)); if (c.cout > 0) row.kelebihan_dibawa_ke_depan = Number(c.cout.toFixed(2)); }
        return row;
      });
    return {
      hari_ini: todayISO, rentang: r.label, dari: from, sampai: to,
      ringkasan: { total_tugas: inRange.length, selesai: done.length, persen_selesai: inRange.length ? Math.round(done.length / inRange.length * 100) : 0, tugas_terlambat_belum_selesai: overdue.length, per_shift: perShift, per_hari: perDay },
      fokus, tugas_berulang, tugas: taskRows, target: planRows,
      refleksi: (window.PlannerHabit ? window.PlannerHabit.reflections(from, to) : []),
      streak: (window.PlannerHabit ? window.PlannerHabit.streak() : undefined)
    };
  }

  /* ---------- Tampilan ---------- */
  function statTiles(d) {
    const s = d.ringkasan, behind = d.target.filter(p => /Tertinggal/.test(p.status)).length, carry = d.target.filter(p => p.kelebihan_dibawa_ke_depan).length;
    const tile = (v, l, cls = '') => `<div class="ai-tile ${cls}"><b>${v}</b><span>${l}</span></div>`;
    return `<div class="ai-tiles">${tile(s.persen_selesai + '%', `selesai (${s.selesai}/${s.total_tugas})`)}${tile(s.tugas_terlambat_belum_selesai, 'terlambat, belum selesai', s.tugas_terlambat_belum_selesai ? 'warn' : '')}${tile(behind, 'target tertinggal jadwal', behind ? 'warn' : '')}${tile(d.fokus.total_menit, 'menit fokus (timer)')}${tile(carry, 'target dengan kelebihan terbawa')}</div>`;
  }
  function md(text) {
    let html = '', list = false;
    for (let line of esc(text).split('\n')) {
      line = line.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>');
      const li = /^\s*(?:[-*•]|\d+[.)])\s+(.*)/.exec(line), h = /^#{1,4}\s+(.*)/.exec(line);
      if (li) { if (!list) { html += '<ul>'; list = true; } html += '<li>' + li[1] + '</li>'; continue; }
      if (list) { html += '</ul>'; list = false; }
      if (h) html += '<h4>' + h[1] + '</h4>'; else if (line.trim()) html += '<p>' + line + '</p>';
    }
    return html + (list ? '</ul>' : '');
  }
  function shell() {
    root.innerHTML = `<div class="plan-toolbar"><div><h2>Analisis AI</h2><p>Ringkasan angka langsung dari tugas dan targetmu, lalu AI membacanya dan memberi saran yang bisa dikerjakan.</p></div></div>
<div class="ai-controls"><div class="field"><label for="aiRange">Rentang waktu</label><select id="aiRange">${Object.entries(RANGES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}</select></div><div class="field"><label for="aiQuestion">Fokus pertanyaan <span style="font-weight:400">(opsional)</span></label><input id="aiQuestion" maxlength="200" placeholder="Contoh: kenapa target membaca tertinggal?"></div><button class="add" id="aiRun" type="button">✦ Analisis dengan AI</button></div>
<div id="aiStats"></div><div id="aiResult" class="ai-result"></div><p class="ai-note">Judul tugas, catatan singkat, jam, status, dan angka target dikirim ke layanan AI melalui Worker milikmu. Email dan kata sandi tidak ikut dikirim.</p>`;
    $('#aiRange').value = range;
    $('#aiRange').onchange = () => { range = $('#aiRange').value; refresh(); };
    $('#aiRun').onclick = run;
  }
  function showCached() {
    const c = readCache()[range], box = $('#aiResult');
    box.innerHTML = c ? `<div class="ai-meta">Analisis terakhir · ${esc(new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(c.at)))}</div>${md(c.text)}<button class="cancel" id="aiCopy" type="button">Salin teks</button>` : '<div class="plan-empty">Belum ada analisis untuk rentang ini. Tekan “Analisis dengan AI”.</div>';
    const b = $('#aiCopy'); if (b) b.onclick = async () => { try { await navigator.clipboard.writeText(c.text); toast('Analisis disalin'); } catch { toast('Tidak bisa menyalin'); } };
  }
  function refresh() {
    try { $('#aiStats').innerHTML = statTiles(collect(range)); } catch (e) { console.error('Ringkasan AI gagal', e); $('#aiStats').innerHTML = ''; }
    showCached();
  }

  /* ---------- Panggilan ke Worker ---------- */
  async function run() {
    if (busy) return;
    const box = $('#aiResult'), btn = $('#aiRun');
    if (!workerUrl()) { box.innerHTML = '<div class="plan-empty">gcalWorkerUrl belum diisi di firebase-config.js, jadi Worker belum bisa dihubungi.</div>'; return; }
    const user = window.firebase && firebase.auth && firebase.apps && firebase.apps.length ? firebase.auth().currentUser : null;
    if (!user) { box.innerHTML = '<div class="plan-empty">Masuk ke akun Planner dulu (tombol Sinkronisasi), lalu coba lagi.</div>'; return; }
    busy = true; btn.disabled = true; btn.textContent = 'Menganalisis…'; box.innerHTML = '<div class="plan-empty">AI sedang membaca tugas dan targetmu…</div>';
    try {
      const data = collect(range), idToken = await user.getIdToken();
      let res;
      try { res = await fetch(workerUrl() + '/ai/analyze', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken, data, question: $('#aiQuestion').value.trim().slice(0, 200) }) }); }
      catch { throw new Error('Worker tidak terjangkau atau memblokir situs ini (CORS). Periksa ALLOWED_ORIGIN di Worker.'); }
      let json = {}; try { json = await res.json(); } catch { /* tanpa isi */ }
      if (!res.ok || json.error) throw new Error(json.message || json.error || ('Worker membalas ' + res.status));
      const cache = readCache(); cache[range] = { text: String(json.text || ''), at: Date.now() }; writeCache(cache);
      showCached();
    } catch (e) {
      box.innerHTML = `<div class="plan-empty ai-error">${esc(e.message || 'Analisis gagal.')}</div>`;
    } finally { busy = false; btn.disabled = false; btn.textContent = '✦ Analisis dengan AI'; }
  }

  /* ---------- Pasang ke halaman ---------- */
  const st = document.createElement('style');
  st.textContent = '.ai-controls{display:grid;grid-template-columns:200px minmax(0,1fr) auto;gap:12px;align-items:end;margin:18px 0 6px}.ai-controls .field{margin:0}.ai-tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin:16px 0}.ai-tile{background:#0b0e15;border:1px solid #1d232f;border-radius:13px;padding:13px 14px}.ai-tile b{display:block;font:700 22px Manrope,sans-serif;color:#edd098}.ai-tile span{font-size:12px;color:#91a3bc}.ai-tile.warn b{color:#ffb8a8}.ai-result{background:#0b0e15;border:1px solid #1d232f;border-radius:13px;padding:18px 20px;line-height:1.65;font-size:14px}.ai-result h4{font:700 15px Manrope,sans-serif;color:#f3e1bc;margin:16px 0 6px}.ai-result h4:first-child{margin-top:0}.ai-result p{margin:6px 0}.ai-result ul{margin:6px 0;padding-left:20px}.ai-result li{margin:4px 0}.ai-result .plan-empty{border:0;padding:24px}.ai-error{color:#ffb8a8}.ai-meta{font-size:11px;color:#8499b4;margin-bottom:10px}.ai-result .cancel{margin-top:12px}.ai-note{font-size:11px;color:#8499b4;margin:12px 2px 0}@media(max-width:700px){.ai-controls{grid-template-columns:1fr}.ai-tiles{grid-template-columns:1fr 1fr}}';
  document.head.appendChild(st);
  shell(); refresh();
  document.querySelectorAll('.mode-tab').forEach(b => b.addEventListener('click', () => {
    root.hidden = b.dataset.mode !== 'ai';
    if (b.dataset.mode === 'ai') refresh();
  }));
  const _r = window.render; if (typeof _r === 'function') window.render = function () { _r.apply(this, arguments); if (!root.hidden) refresh(); };
})();
