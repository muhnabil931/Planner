'use strict';
/* Timer fokus per tugas (ala Pomodoro).
   Sesi memakai jam sistem (bukan hitungan layar), jadi tetap akurat walau tab di latar belakang atau halaman dimuat ulang.
   Menit fokus tersimpan di tugas (focusMin dan focusLog) sehingga ikut tersinkron dan ikut dibaca Analisis AI. */
(() => {
  const AKEY = 'planner.focus.active.v1';
  const PRESETS = [15, 25, 45, 60];
  let modal = null, pill = null, ticker = null, lastMinutes = Number(localStorage.getItem('planner.focus.last') || 25) || 25;
  const read = () => { try { return JSON.parse(localStorage.getItem(AKEY)) || null; } catch { return null; } };
  const write = s => { try { s ? localStorage.setItem(AKEY, JSON.stringify(s)) : localStorage.removeItem(AKEY); } catch { /* penyimpanan tidak tersedia */ } };
  const elapsedMs = s => s ? s.accum + (s.running ? Date.now() - s.startedAt : 0) : 0;
  const clock = sec => { sec = Math.max(0, Math.ceil(sec)); return String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0'); };
  const minLabel = m => { m = Math.round(m); return m >= 60 ? `${Math.floor(m / 60)} j${m % 60 ? ' ' + (m % 60) + ' mnt' : ''}` : `${m} mnt`; };
  const taskOf = id => tasks.find(t => t.id === id);

  /* ---------- Catatan menit fokus ---------- */
  function logFocus(taskId, minutes, startedAt) {
    const t = taskOf(taskId); if (!t || minutes < 1) return false;
    const m = Math.round(minutes);
    t.focusMin = (Number(t.focusMin) || 0) + m;
    t.focusLog = [...(Array.isArray(t.focusLog) ? t.focusLog : []), { d: iso(new Date(startedAt || Date.now())), m, at: Date.now() }].slice(-80);
    t.updatedAt = Date.now();
    save();
    return true;
  }
  function focusByDay() {
    const map = {};
    for (const t of tasks) for (const l of (t.focusLog || [])) if (l && l.d) map[l.d] = (map[l.d] || 0) + (Number(l.m) || 0);
    return map;
  }

  /* ---------- Bunyi dan notifikasi ---------- */
  function alertDone(title, body) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) { const c = new Ctx(); [0, 0.28].forEach(d => { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = 880; o.connect(g); g.connect(c.destination); g.gain.setValueAtTime(0.0001, c.currentTime + d); g.gain.exponentialRampToValueAtTime(0.25, c.currentTime + d + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + d + 0.22); o.start(c.currentTime + d); o.stop(c.currentTime + d + 0.25); }); setTimeout(() => c.close && c.close(), 900); }
    } catch { /* bunyi tidak tersedia */ }
    try { navigator.vibrate && navigator.vibrate([220, 110, 220]); } catch { /* tanpa getar */ }
    try { if ('Notification' in window && Notification.permission === 'granted') new Notification(title, { body, icon: './icons/icon-192.png', tag: 'planner-focus' }); } catch { /* tanpa notifikasi */ }
  }

  /* ---------- Siklus sesi ---------- */
  function start(taskId, minutes, kind = 'focus') {
    const t = taskOf(taskId);
    write({ taskId, title: kind === 'break' ? 'Istirahat' : (t ? t.title : 'Tugas'), kind, total: Math.round(minutes * 60), accum: 0, startedAt: Date.now(), began: Date.now(), running: true });
    if (kind === 'focus') { lastMinutes = minutes; try { localStorage.setItem('planner.focus.last', String(minutes)); } catch { /* abaikan */ } }
    try { if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission(); } catch { /* abaikan */ }
    startTicker(); drawModal(); drawPill();
  }
  function pause() { const s = read(); if (!s || !s.running) return; s.accum = elapsedMs(s); s.running = false; write(s); drawModal(); drawPill(); }
  function resume() { const s = read(); if (!s || s.running) return; s.startedAt = Date.now(); s.running = true; write(s); startTicker(); drawModal(); drawPill(); }
  function complete(auto) {
    const s = read(); if (!s) return;
    const ms = auto ? s.total * 1000 : elapsedMs(s), mins = ms / 60000;
    write(null); stopTicker();
    if (s.kind === 'break') { if (auto) alertDone('Istirahat selesai', 'Siap kembali fokus?'); drawModal({ done: true, kind: 'break', title: s.title }); drawPill(); return; }
    const ok = logFocus(s.taskId, mins, s.began);
    if (auto) alertDone('Sesi fokus selesai', `${s.title} · ${minLabel(mins)} tercatat`);
    drawModal({ done: true, kind: 'focus', title: s.title, minutes: ok ? Math.round(mins) : 0, taskId: s.taskId }); drawPill(); drawStats();
  }
  function discard() { write(null); stopTicker(); closeModal(); drawPill(); document.title = baseTitle; }
  const baseTitle = document.title;
  function startTicker() { if (ticker) return; ticker = setInterval(tick, 500); }
  function stopTicker() { clearInterval(ticker); ticker = null; document.title = baseTitle; }
  function tick() {
    const s = read(); if (!s) { stopTicker(); return; }
    if (s.running && elapsedMs(s) >= s.total * 1000) { complete(true); return; }
    const left = s.total - elapsedMs(s) / 1000;
    document.title = (s.running ? '⏱ ' : '⏸ ') + clock(left) + ' · ' + baseTitle;
    const big = modal && modal.querySelector('[data-clock]'); if (big) { big.textContent = clock(left); const bar = modal.querySelector('[data-bar]'); if (bar) bar.style.width = Math.min(100, elapsedMs(s) / (s.total * 10)) + '%'; }
    if (pill) pill.querySelector('b').textContent = clock(left);
  }

  /* ---------- Jendela ---------- */
  function ensureModal() {
    if (modal) return modal;
    modal = document.createElement('div'); modal.id = 'focusModal'; modal.className = 'modal-backdrop'; document.body.appendChild(modal);
    modal.addEventListener('click', e => {
      if (e.target === modal) return closeModal();
      const b = e.target.closest('[data-fa]'); if (!b) return;
      const a = b.dataset.fa, s = read();
      if (a === 'close') closeModal();
      else if (a === 'preset') { modal.querySelector('[name=min]').value = b.dataset.v; modal.querySelectorAll('[data-fa=preset]').forEach(x => x.classList.toggle('on', x === b)); }
      else if (a === 'start') { const v = Math.round(Number(modal.querySelector('[name=min]').value)); if (!(v >= 1 && v <= 240)) { toast('Isi lama fokus antara 1 dan 240 menit'); return; } start(modal.dataset.task, v); }
      else if (a === 'pause') pause();
      else if (a === 'resume') resume();
      else if (a === 'finish') { if (s && elapsedMs(s) < 30000) { discard(); toast('Sesi terlalu singkat, tidak dicatat'); } else complete(false); }
      else if (a === 'discard') { if (confirm('Batalkan sesi ini tanpa mencatat waktu?')) discard(); }
      else if (a === 'break') start(modal.dataset.task || '', Number(b.dataset.v) || 5, 'break');
      else if (a === 'again') { drawModal({ idle: modal.dataset.task }); }
      else if (a === 'markdone') { const t = taskOf(modal.dataset.task); if (t && !t.done) { t.done = true; t.updatedAt = Date.now(); save(); toast('Tugas ditandai selesai'); } closeModal(); }
    });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });
    return modal;
  }
  const closeModal = () => { if (modal) modal.classList.remove('open'); drawPill(); };
  function drawModal(view) {
    if (!modal) { if (!view && !read()) return; ensureModal(); }
    const s = read();
    let body;
    if (view && view.done) {
      modal.dataset.task = view.taskId || '';
      const t = view.taskId ? taskOf(view.taskId) : null;
      body = view.kind === 'break'
        ? `<h2>Istirahat selesai</h2><p class="fc-sub">Siap kembali fokus?</p><div class="form-actions"><button class="cancel" data-fa="close">Tutup</button></div>`
        : `<h2>Sesi selesai ✓</h2><p class="fc-sub">${esc(view.title)}</p><div class="fc-big">${view.minutes ? minLabel(view.minutes) : '—'}</div><p class="fc-sub">${view.minutes ? 'tercatat di tugas ini' : 'sesi terlalu singkat untuk dicatat'}</p><div class="fc-row"><button class="cancel" data-fa="break" data-v="5">Istirahat 5 mnt</button><button class="cancel" data-fa="break" data-v="15">Istirahat 15 mnt</button></div><div class="form-actions"><button class="cancel" data-fa="again">Sesi lagi</button>${t && !t.done ? '<button class="cancel" data-fa="markdone">Tandai tugas selesai</button>' : ''}<button class="save" data-fa="close">Selesai</button></div>`;
    } else if (view && view.idle) {
      const t = taskOf(view.idle); modal.dataset.task = view.idle;
      body = `<h2>Mulai sesi fokus</h2><p class="fc-sub">${esc(t ? t.title : '')}</p>${t && t.focusMin ? `<p class="fc-sub">Total fokus tugas ini: ${minLabel(t.focusMin)}</p>` : ''}<div class="fc-row">${PRESETS.map(p => `<button type="button" class="fc-preset ${p === lastMinutes ? 'on' : ''}" data-fa="preset" data-v="${p}">${p} mnt</button>`).join('')}</div><div class="field" style="margin-top:14px"><label>Lama fokus (menit)</label><input name="min" type="number" min="1" max="240" step="1" value="${lastMinutes}"></div><div class="form-actions"><button class="cancel" data-fa="close">Batal</button><button class="save" data-fa="start">▶ Mulai</button></div>`;
    } else if (s) {
      modal.dataset.task = s.taskId || '';
      const left = s.total - elapsedMs(s) / 1000;
      body = `<h2>${s.kind === 'break' ? 'Istirahat' : 'Sedang fokus'}</h2><p class="fc-sub">${s.kind === 'break' ? 'Regangkan badan, minum air.' : esc(s.title)}</p><div class="fc-clock" data-clock>${clock(left)}</div><div class="progress-bar"><i data-bar style="width:${Math.min(100, elapsedMs(s) / (s.total * 10))}%"></i></div><div class="fc-row" style="margin-top:20px">${s.running ? '<button class="cancel" data-fa="pause">⏸ Jeda</button>' : '<button class="save" data-fa="resume">▶ Lanjut</button>'}<button class="cancel" data-fa="finish">${s.kind === 'break' ? 'Lewati' : '■ Selesai &amp; catat'}</button></div><div class="form-actions"><button class="cancel" data-fa="close">Sembunyikan</button><button class="cancel" data-fa="discard">Batalkan</button></div>`;
    } else { return; }
    modal.innerHTML = `<div class="modal fc-modal">${body}</div>`;
    modal.classList.add('open');
  }
  function openFocus(taskId) {
    ensureModal();
    const s = read();
    if (s && s.kind === 'focus' && s.taskId === taskId) return drawModal();
    if (s) { if (!confirm('Masih ada sesi yang berjalan. Batalkan dan mulai sesi baru?')) return drawModal(); write(null); stopTicker(); }
    drawModal({ idle: taskId });
  }

  /* ---------- Penanda kecil dan kartu ringkasan ---------- */
  function drawPill() {
    const s = read();
    if (!s || (modal && modal.classList.contains('open'))) { if (pill) pill.hidden = true; return; }
    if (!pill) { pill = document.createElement('button'); pill.id = 'focusPill'; pill.type = 'button'; pill.innerHTML = '<span></span><b></b><i></i>'; pill.onclick = () => drawModal(); document.body.appendChild(pill); }
    pill.hidden = false; pill.querySelector('span').textContent = s.running ? '⏱' : '⏸'; pill.querySelector('i').textContent = s.title.length > 22 ? s.title.slice(0, 21) + '…' : s.title;
    pill.querySelector('b').textContent = clock(s.total - elapsedMs(s) / 1000);
  }
  function drawStats() {
    const side = document.querySelector('.side'); if (!side) return;
    let card = document.getElementById('focusStats');
    if (!card) { card = document.createElement('section'); card.id = 'focusStats'; card.className = 'side-card'; const first = side.querySelector('.side-card'); first ? first.insertAdjacentElement('afterend', card) : side.prepend(card); }
    const by = focusByDay(), start = new Date(today); start.setDate(start.getDate() - ((start.getDay() + 6) % 7));
    const days = Array.from({ length: 7 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); const k = iso(d); return { k, label: new Intl.DateTimeFormat('id-ID', { weekday: 'narrow' }).format(d), m: by[k] || 0, today: k === todayISO }; });
    const week = days.reduce((n, d) => n + d.m, 0), max = Math.max(30, ...days.map(d => d.m));
    card.innerHTML = `<h3 class="side-title">Waktu fokus</h3><div class="fc-stat"><div><b>${minLabel(by[todayISO] || 0)}</b><span>hari ini</span></div><div><b>${minLabel(week)}</b><span>minggu ini</span></div></div><div class="fc-bars">${days.map(d => `<div class="${d.today ? 'now' : ''}"><i style="height:${Math.max(3, Math.round(d.m / max * 46))}px" title="${minLabel(d.m)}"></i><span>${d.label}</span></div>`).join('')}</div>`;
  }

  /* ---------- Pasang ke daftar tugas ---------- */
  const _th = taskHTML;
  taskHTML = function (t) {
    let h = _th(t);
    try {
      if (!t.__p && t.focusMin) h = h.replace('</div><div><span class="priority', `<div class="task-focus">⏱ ${minLabel(t.focusMin)} fokus</div></div><div><span class="priority`);
      if (!t.__p && !t.done) h = h.replace('<span class="task-actions">', `<span class="task-actions"><button class="focus-btn" data-focus="${esc(t.id)}" aria-label="Mulai fokus">▶ Fokus</button>`);
    } catch (e) { console.error(e); }
    return h;
  };
  document.addEventListener('click', e => { const b = e.target.closest('[data-focus]'); if (b) openFocus(b.dataset.focus); });
  const _r = window.render; if (typeof _r === 'function') window.render = function () { _r.apply(this, arguments); drawStats(); };
  const st = document.createElement('style');
  st.textContent = '.focus-btn{border:1px solid #8a6a2a!important;background:#3a3120!important;color:#f1c968!important;border-radius:7px;padding:6px 9px;font-size:11px;font-weight:700}.focus-btn:hover{background:#4a3d22!important}.task-focus{font-size:11px;color:#d49828;margin-top:5px;font-weight:600}.fc-modal{text-align:center}.fc-modal h2{margin-bottom:6px}.fc-sub{margin:4px 0 0;color:#b9ae94;font-size:13px;overflow-wrap:anywhere}.fc-clock{font:800 68px/1.1 Manrope,sans-serif;letter-spacing:-2px;color:#f1c968;margin:18px 0 14px;font-variant-numeric:tabular-nums}.fc-big{font:800 34px Manrope,sans-serif;color:#f1c968;margin:14px 0 2px}.fc-row{display:flex;gap:9px;justify-content:center;flex-wrap:wrap;margin-top:14px}.fc-row button{flex:1 1 0;min-width:110px}.fc-preset{border:1px solid #3d4d6b;background:#131a29;color:#e7dfca;border-radius:10px;padding:10px 12px;font-weight:700}.fc-preset.on{background:#3a3120;border-color:#d49828;color:#f1c968}.fc-modal .form-actions{justify-content:center;flex-wrap:wrap}.fc-modal .field{text-align:left}#focusPill{position:fixed;left:50%;transform:translateX(-50%);bottom:18px;z-index:6;display:flex;align-items:center;gap:9px;background:#101723;border:1px solid #d49828;color:#f4ecd8;border-radius:99px;padding:9px 16px;box-shadow:0 10px 30px #0008;font-size:13px}#focusPill b{font-variant-numeric:tabular-nums;color:#f1c968}#focusPill i{font-style:normal;color:#b9ae94}#focusPill[hidden]{display:none}.fc-stat{display:flex;gap:22px}.fc-stat b{display:block;font:700 18px Manrope,sans-serif;color:#f1c968}.fc-stat span{font-size:12px;color:#94a7c0}.fc-bars{display:flex;gap:7px;align-items:flex-end;height:68px;margin-top:16px}.fc-bars div{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:5px;height:100%}.fc-bars i{display:block;width:100%;max-width:26px;border-radius:5px;background:#3d4d6b}.fc-bars .now i{background:#d49828}.fc-bars span{font-size:10px;color:#94a7c0}';
  document.head.appendChild(st);

  /* Sesi yang sudah berjalan saat halaman dibuka lagi */
  const s0 = read();
  if (s0) { if (s0.running && elapsedMs(s0) >= s0.total * 1000) { complete(true); toast('Sesi fokus selesai saat kamu pergi'); } else { startTicker(); drawPill(); } }
  drawStats();
  try { render(); } catch (e) { console.error(e); }   // gambar ulang agenda agar tombol Fokus dan penanda ↻ langsung tampil
})();
