'use strict';
/* Tambah tugas dengan kalimat biasa.
   Contoh: "besok jam 9 rapat dengan Budi, penting" -> tugas lengkap (tanggal, jam, shift, prioritas).
   - Dibaca AI lewat Worker (/ai/parse) bila sudah masuk akun dan jatah AI ada.
   - Bila AI tidak tersedia atau jatahnya habis, dibaca oleh pembaca lokal di bawah (tanpa AI, tanpa biaya). */
(() => {
  const mainCard = document.querySelector('.main-card');
  if (!mainCard) return;

  /* ---------- Pembaca lokal ---------- */
  const DAYS = { minggu: 0, ahad: 0, senin: 1, selasa: 2, rabu: 3, kamis: 4, jumat: 5, "jum'at": 5, sabtu: 6 };
  const MONTHS = { januari: 1, jan: 1, februari: 2, feb: 2, maret: 3, mar: 3, april: 4, apr: 4, mei: 5, juni: 6, jun: 6, juli: 7, jul: 7, agustus: 8, agu: 8, agt: 8, september: 9, sep: 9, sept: 9, oktober: 10, okt: 10, november: 11, nov: 11, desember: 12, des: 12 };
  const pad = n => String(n).padStart(2, '0');
  const addDays = (isoStr, n) => { const d = new Date(isoStr + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
  const validDate = (y, m, d) => { const x = new Date(y, m - 1, d, 12); return x.getFullYear() === y && x.getMonth() === m - 1 && x.getDate() === d; };

  function parseLocal(input, baseISO) {
    const base = baseISO || todayISO;
    let s = ' ' + String(input || '').replace(/\s+/g, ' ').trim() + ' ';
    const out = { title: '', date: base, time: '', endTime: '', priority: 'Sedang', shift: '', tags: [], est: 0, note: '' };
    const cut = re => { const m = re.exec(s); if (m) s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length); return m; };

    // label (#kerja) dan prioritas (#tinggi)
    let m;
    const tagRe = /\s#([\p{L}\d_-]{1,20})/gu;
    while ((m = tagRe.exec(s))) {
      const w = m[1].toLowerCase();
      if (w === 'tinggi') out.priority = 'Tinggi'; else if (w === 'rendah') out.priority = 'Rendah'; else if (w === 'sedang') out.priority = 'Sedang';
      else if (!out.tags.includes(w) && out.tags.length < 5) out.tags.push(w);
    }
    s = s.replace(tagRe, ' ');

    // prioritas dari kata
    if (cut(/\s(?:prioritas\s+tinggi|penting(?:\s+banget)?|urgent|segera|genting|darurat)(?=[\s,.;!]|$)/i)) out.priority = 'Tinggi';
    else if (cut(/\s(?:prioritas\s+rendah|santai|tidak\s+mendesak|kalau\s+sempat|kalo\s+sempat)(?=[\s,.;!]|$)/i)) out.priority = 'Rendah';

    // estimasi durasi: "selama 45 menit", "durasi 1 jam", "(30 menit)", "estimasi 2 jam"
    m = cut(/\s(?:selama|durasi|estimasi|sekitar|kira-kira|\()\s*(\d+(?:[.,]\d+)?)\s*(menit|mnt|jam)\)?(?=[\s,.;!]|$)/i);
    if (m) { const n = parseFloat(m[1].replace(',', '.')); out.est = Math.min(1440, Math.round(/jam/i.test(m[2]) ? n * 60 : n)); }

    // tanggal
    if (cut(/\s(?:hari\s+ini|nanti\s+hari\s+ini)(?=[\s,.;!]|$)/i)) out.date = base;
    else if (cut(/\s(?:lusa)(?=[\s,.;!]|$)/i)) out.date = addDays(base, 2);
    else if (cut(/\s(?:besok|bsk|esok)(?:\s+hari)?(?=[\s,.;!]|$)/i)) out.date = addDays(base, 1);
    else if ((m = cut(/\s(\d{4})-(\d{1,2})-(\d{1,2})(?=[\s,.;!]|$)/))) { if (validDate(+m[1], +m[2], +m[3])) out.date = `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`; }
    else if ((m = cut(/\s(\d{1,2})[/.](\d{1,2})(?:[/.](\d{2,4}))?(?![\d:])(?=[\s,;!]|$)/))) {
      let y = m[3] ? +m[3] : new Date(base + 'T12:00:00').getFullYear(); if (y < 100) y += 2000;
      if (validDate(y, +m[2], +m[1])) { out.date = `${y}-${pad(+m[2])}-${pad(+m[1])}`; if (!m[3] && out.date < base) out.date = `${y + 1}-${pad(+m[2])}-${pad(+m[1])}`; }
    } else if ((m = cut(/\s(?:tgl\.?|tanggal)?\s*(\d{1,2})\s+(januari|februari|maret|april|mei|juni|juli|agustus|september|oktober|november|desember|jan|feb|mar|apr|jun|jul|agu|agt|sept|sep|okt|nov|des)\w*(?:\s+(\d{4}))?(?=[\s,.;!]|$)/i))) {
      let y = m[3] ? +m[3] : new Date(base + 'T12:00:00').getFullYear(); const mo = MONTHS[m[2].toLowerCase()];
      if (mo && validDate(y, mo, +m[1])) { out.date = `${y}-${pad(mo)}-${pad(+m[1])}`; if (!m[3] && out.date < base) out.date = `${y + 1}-${pad(mo)}-${pad(+m[1])}`; }
    } else if ((m = cut(/\s(?:hari\s+)?(senin|selasa|rabu|kamis|jumat|jum'at|sabtu|minggu|ahad)(\s+depan)?(?=[\s,.;!]|$)/i))) {
      const want = DAYS[m[1].toLowerCase()], cur = new Date(base + 'T12:00:00').getDay();
      let diff = (want - cur + 7) % 7; if (m[2]) diff = diff === 0 ? 7 : diff + (diff <= 0 ? 7 : 0);
      out.date = addDays(base, diff);
    } else if (cut(/\s(?:minggu\s+depan|pekan\s+depan)(?=[\s,.;!]|$)/i)) out.date = addDays(base, 7);

    // jam: rentang "jam 9-10", "jam 9 sampai 11"
    const T = (h, mi, cue) => {
      h = +h; mi = mi ? +mi : 0; if (h > 24 || mi > 59) return '';
      if (cue) { cue = cue.toLowerCase(); if ((cue === 'sore' || cue === 'malam') && h < 12) h += 12; if (cue === 'siang' && h < 11) h += 12; if (cue === 'malam' && h === 12) h = 0; if (cue === 'pagi' && h === 12) h = 0; }
      if (h === 24) h = 0; return `${pad(h)}:${pad(mi)}`;
    };
    m = cut(/\s(?:jam|pukul|pkl)\s*(\d{1,2})(?:[.:](\d{2}))?\s*(?:-|–|sampai|s\/d|hingga)\s*(?:jam\s*)?(\d{1,2})(?:[.:](\d{2}))?\s*(pagi|siang|sore|malam)?(?=[\s,;!]|$)/i);
    if (m) { out.time = T(m[1], m[2], m[5] && +m[1] < 12 ? m[5] : ''); out.endTime = T(m[3], m[4], m[5]); }
    else {
      m = cut(/\s(?:jam|pukul|pkl)\s*(\d{1,2})(?:[.:](\d{2}))?\s*(pagi|siang|sore|malam)?(?=[\s,;!]|$)/i)
        || cut(/\s(\d{1,2})[.:](\d{2})\s*(pagi|siang|sore|malam)?(?=[\s,;!]|$)/i)
        || cut(/\s(\d{1,2})()\s+(pagi|siang|sore|malam)(?=[\s,;!]|$)/i);
      if (m) out.time = T(m[1], m[2], m[3]);
    }
    if (out.endTime && out.time && out.endTime <= out.time) out.endTime = '';

    // shift dari kata (bila tanpa jam)
    const cue = /\s(?:di\s+)?(?:shift\s+)?(pagi|sore|malam)(?=[\s,.;!]|$)/i.exec(s);
    if (!out.time && cue) { out.shift = cue[1][0].toUpperCase() + cue[1].slice(1).toLowerCase(); s = s.slice(0, cue.index) + ' ' + s.slice(cue.index + cue[0].length); }
    out.shift = out.time ? shiftForTime(out.time) : (out.shift || 'Pagi');

    // judul: buang kata pembuka dan sambungan sisa
    let title = s.replace(/\s+/g, ' ').trim()
      .replace(/^(?:tolong\s+|mohon\s+)?(?:tambahkan|tambah|catat|buat(?:kan)?(?:\s+tugas)?|ingatkan(?:\s+(?:saya|aku))?(?:\s+untuk)?|jadwalkan|agendakan|rencana|tugas)\s*[:,-]?\s*/i, '')
      .replace(/^(?:untuk|pada|di|ke|sekitar)\s+/i, '')
      .replace(/(?:\s+(?:pada|di|untuk|sekitar|jam|pukul|tgl|tanggal|hari|dan|nanti|,))+$/i, '')
      .replace(/^[\s,;:.\-–—]+|[\s,;:.\-–—]+$/g, '').trim();
    if (title) title = title[0].toUpperCase() + title.slice(1);
    out.title = title.slice(0, 90);
    return out;
  }
  window.PlannerQuick = { parseLocal };

  /* ---------- Bar input ---------- */
  const bar = document.createElement('div');
  bar.className = 'quick-add';
  bar.innerHTML = '<div class="qa-row"><input id="qaInput" type="text" maxlength="240" autocomplete="off" placeholder="Ketik biasa: besok jam 9 rapat dengan Budi, penting" aria-label="Tambah tugas dengan kalimat biasa"><button type="button" id="qaBtn" class="add">✦ Tambah</button></div><div class="qa-result" id="qaResult" hidden></div>';
  const tabsRow = mainCard.querySelector('.tabs-row');
  mainCard.insertBefore(bar, tabsRow);
  const st = document.createElement('style');
  st.textContent = '.quick-add{margin:0 0 16px}.qa-row{display:flex;gap:10px}.qa-row input{flex:1;min-width:0;border:1px solid #2c3857;background:#080b12;color:#f4ecd8;border-radius:11px;padding:11px 13px;outline:none}.qa-row input:focus{border-color:#e3ae3a;box-shadow:0 0 0 3px #d4982833}.qa-row input::placeholder{color:#7d8aa5}.qa-row button{white-space:nowrap}.qa-result{margin-top:9px;padding:9px 12px;border:1px solid #5a4521;background:linear-gradient(140deg,#261e0e,#0c101a);border-radius:10px;font-size:13px;color:#e7dfca;display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}.qa-result[hidden]{display:none}.qa-result b{color:#f1c968}.qa-result small{color:#a9a08a}.qa-result button{border:1px solid #3d4d6b;background:#111826;color:#e7dfca;border-radius:8px;padding:5px 10px;font-size:12px}.qa-err{border-color:#6a3030;background:#2a1618}';
  document.head.appendChild(st);

  const input = bar.querySelector('#qaInput'), btn = bar.querySelector('#qaBtn'), box = bar.querySelector('#qaResult');
  let busy = false, lastIds = [];
  const workerUrl = () => String((window.PLANNER_FIREBASE_CONFIG || {}).gcalWorkerUrl || '').trim().replace(/\/+$/, '');

  async function parseWithAI(text) {
    const url = workerUrl();
    const user = window.firebase && firebase.auth && firebase.apps && firebase.apps.length ? firebase.auth().currentUser : null;
    if (!url || !user) return { tasks: null, why: !user ? 'belum masuk akun' : 'Worker belum diatur' };
    const idToken = await user.getIdToken();
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 14000);
    try {
      const res = await fetch(url + '/ai/parse', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: ctl.signal, body: JSON.stringify({ idToken, text, today: todayISO }) });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json.error) return { tasks: null, why: json.error === 'quota' ? 'jatah AI hari ini habis' : (json.message || 'AI tidak tersedia') };
      return { tasks: Array.isArray(json.tasks) && json.tasks.length ? json.tasks : null, why: 'AI tidak menemukan tugas' };
    } catch { return { tasks: null, why: 'AI tidak terjangkau' }; }
    finally { clearTimeout(timer); }
  }

  const sanitize = r => {
    const okDate = /^\d{4}-\d{2}-\d{2}$/.test(r.date || '') ? r.date : todayISO;
    const time = /^([01]\d|2[0-3]):[0-5]\d$/.test(r.time || '') ? r.time : '';
    const end = time && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.endTime || '') && r.endTime > time ? r.endTime : '';
    return {
      id: crypto.randomUUID(), title: String(r.title || '').trim().slice(0, 90), note: String(r.note || '').trim().slice(0, 120),
      date: okDate, time, endTime: end, shift: time ? shiftForTime(time) : (['Pagi', 'Sore', 'Malam'].includes(r.shift) ? r.shift : 'Pagi'),
      priority: ['Tinggi', 'Sedang', 'Rendah'].includes(r.priority) ? r.priority : 'Sedang', done: false, updatedAt: Date.now(),
      ...(Number(r.est) > 0 ? { est: Math.min(1440, Math.round(Number(r.est))) } : {}),
      ...(Array.isArray(r.tags) && r.tags.length ? { tags: r.tags.map(x => String(x).toLowerCase().replace(/[^\p{L}\d_-]/gu, '')).filter(Boolean).slice(0, 5) } : {})
    };
  };

  function describe(t) {
    const d = t.date === todayISO ? 'Hari ini' : fmt(new Date(t.date + 'T12:00:00'), { weekday: 'short', day: 'numeric', month: 'short' });
    return `<b>${esc(t.title)}</b> <small>· ${esc(d)}${t.time ? ' ' + esc(t.time) + (t.endTime ? '–' + esc(t.endTime) : '') : ' · Shift ' + esc(t.shift)} · ${esc(t.priority)}${t.est ? ' · ' + t.est + ' mnt' : ''}${(t.tags || []).length ? ' · ' + t.tags.map(x => '#' + esc(x)).join(' ') : ''}</small>`;
  }

  async function run() {
    const text = input.value.trim();
    if (!text || busy) return;
    busy = true; btn.disabled = true; btn.textContent = 'Membaca…'; box.hidden = true;
    let rows = null, via = 'AI', why = '';
    try {
      const ai = await parseWithAI(text);
      rows = ai.tasks; why = ai.why;
      if (!rows) { via = 'lokal'; const l = parseLocal(text); rows = l.title ? [l] : []; }
      const made = rows.map(sanitize).filter(t => t.title);
      if (!made.length) { box.className = 'qa-result qa-err'; box.innerHTML = 'Saya belum menangkap tugasnya. Coba tulis seperti: <b>besok jam 9 rapat dengan Budi</b>'; box.hidden = false; return; }
      for (const t of made) tasks.push(t);
      lastIds = made.map(t => t.id);
      save(); input.value = '';
      box.className = 'qa-result';
      box.innerHTML = `<span>✓ ${made.map(describe).join('<br>✓ ')}${via === 'lokal' ? `<br><small>Dibaca tanpa AI (${esc(why)}).</small>` : ''}</span><button type="button" data-qa-undo>Urungkan</button>`;
      box.hidden = false;
    } catch (e) {
      console.error(e); box.className = 'qa-result qa-err'; box.textContent = 'Tugas belum bisa ditambahkan. Coba lagi.'; box.hidden = false;
    } finally { busy = false; btn.disabled = false; btn.textContent = '✦ Tambah'; input.focus(); }
  }
  btn.onclick = run;
  input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); run(); } });
  box.addEventListener('click', e => {
    if (!e.target.closest('[data-qa-undo]')) return;
    const ids = new Set(lastIds); if (!ids.size) return;
    ids.forEach(id => window.PlannerSync?.remove(id));
    tasks = tasks.filter(t => !ids.has(t.id)); lastIds = []; save(); box.hidden = true; toast('Dibatalkan');
  });
})();
