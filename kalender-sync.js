'use strict';
// Sinkronisasi Planner -> Google Calendar (satu arah).
// - Memakai kalender khusus bernama "Planner" yang dibuat oleh aplikasi ini (scope calendar.app.created),
//   sehingga kalender pribadimu yang lain tidak disentuh.
// - ID event dibuat dari ID tugas, jadi sinkronisasi dari beberapa perangkat tidak menggandakan event.
(() => {
  const SCOPE = 'https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/calendar.app.created';
  const API = 'https://www.googleapis.com/calendar/v3';
  const DURATION = 60; // menit, untuk tugas yang punya jam
  const K = { srv: 'planner.gcal.server.v1', byAcct: 'planner.gcal.byaccount.v1', acct: 'planner.gcal.account.v1', cal: 'planner.gcal.calendar.v1', on: 'planner.gcal.on.v1', hash: 'planner.gcal.hash.v1', last: 'planner.gcal.last.v1' };

  const read = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v === null || v === undefined ? d : v; } catch { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* penyimpanan penuh/diblokir */ } };
  const clientId = () => String((window.PLANNER_FIREBASE_CONFIG || {}).googleClientId || '').trim();
  const configured = () => !!clientId() && !clientId().startsWith('GANTI_');
  const allTasks = () => (typeof tasks !== 'undefined' && Array.isArray(tasks) ? tasks : []);
  const allPlans = () => (typeof plans !== 'undefined' && Array.isArray(plans) ? plans : []);
  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const pad = n => String(n).padStart(2, '0');
  const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta'; } catch { return 'Asia/Jakarta'; } };
  const validDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
  const validTime = s => /^\d{2}:\d{2}$/.test(String(s || ''));
  const hashOf = s => { let x = 5381; for (let i = 0; i < s.length; i++) x = ((x << 5) + x + s.charCodeAt(i)) | 0; return x; };

  // Mode "masuk sekali": refresh token disimpan di Worker (bukan di browser), browser hanya meminta token pendek.
  const workerUrl = () => String((window.PLANNER_FIREBASE_CONFIG || {}).gcalWorkerUrl || '').trim().replace(/\/+$/, '');
  const serverMode = () => !!workerUrl();
  const serverLinked = () => serverMode() && !!read(K.srv, false);
  async function workerCall(path, body) {
    const user = window.firebase && firebase.auth && firebase.apps && firebase.apps.length ? firebase.auth().currentUser : null;
    if (!user) throw new Error('Masuk ke akun Planner terlebih dahulu (tombol Sinkronisasi).');
    const idToken = await user.getIdToken();
    let res;
    try { res = await fetch(workerUrl() + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken, ...(body || {}) }) }); }
    catch { throw new Error('Worker tidak terjangkau atau memblokir situs ini (CORS). Tekan “Periksa koneksi”, atau cek ALLOWED_ORIGIN di Worker: harus persis ' + location.origin + '.'); }
    let json = {};
    try { json = await res.json(); } catch { /* tanpa isi */ }
    if (!res.ok || json.error) { const err = new Error(json.message || json.error || ('Worker membalas ' + res.status)); err.code = json.error || ''; err.status = res.status; throw err; }
    return json;
  }

  let token = '', tokenExp = 0, busy = false, note = '', debounce = null, lastSig = '', pendingToken = null;
  const tokenValid = () => !!token && Date.now() < tokenExp - 60000;
  const refresh = () => { try { window.PlannerSync && window.PlannerSync.refreshUI && window.PlannerSync.refreshUI(); } catch { /* panel belum tampil */ } };
  const setNote = text => { note = text; refresh(); };

  // choose=true: Google menampilkan pilihan akun (bisa memilih akun yang berbeda dari yang sedang login di browser).
  function getToken(choose) {
    if (!choose && tokenValid()) return Promise.resolve(token);
    if (serverLinked() && !choose) {
      if (!pendingToken) pendingToken = (async () => {
        try {
          const j = await workerCall('/gcal/token', {});
          token = j.access_token; tokenExp = Date.now() + (Number(j.expires_in) || 3600) * 1000;
          return token;
        } catch (e) {
          if (e.code === 'not_connected') { write(K.srv, false); write(K.on, false); token = ''; tokenExp = 0; }
          throw e;
        } finally { pendingToken = null; }
      })();
      return pendingToken;
    }
    if (serverMode() && !choose) return Promise.reject(new Error('Google Calendar belum tersambung ke Worker. Tekan “Hubungkan Google Calendar”.'));
    return new Promise((resolve, reject) => {
      if (!(window.google && google.accounts && google.accounts.oauth2)) {
        reject(new Error('Layanan Google belum termuat. Periksa koneksi internet lalu coba lagi.'));
        return;
      }
      const saved = read(K.acct, '');
      const client = google.accounts.oauth2.initTokenClient({
        client_id: clientId(),
        scope: SCOPE,
        ...(!choose && saved ? { hint: saved } : {}),
        callback: async r => {
          if (!r || r.error) { reject(new Error((r && (r.error_description || r.error)) || 'Izin Google ditolak.')); return; }
          token = r.access_token;
          tokenExp = Date.now() + (Number(r.expires_in) || 3600) * 1000;
          try { await adoptAccount(); } catch (e) { reject(e); return; }
          resolve(token);
        },
        error_callback: e => {
          const type = e && e.type;
          reject(new Error(type === 'popup_closed' ? 'Jendela izin Google ditutup sebelum selesai.' : type === 'popup_failed_to_open' ? 'Popup diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.' : 'Izin Google tidak diberikan.'));
        }
      });
      client.requestAccessToken({ prompt: choose ? 'select_account' : '' });
    });
  }

  // Mode Worker: Google mengirim "code" sekali, Worker menukarnya dengan izin jangka panjang.
  function getCode() {
    return new Promise((resolve, reject) => {
      if (!(window.google && google.accounts && google.accounts.oauth2 && google.accounts.oauth2.initCodeClient)) { reject(new Error('Layanan Google belum termuat. Periksa koneksi internet lalu coba lagi.')); return; }
      const client = google.accounts.oauth2.initCodeClient({
        client_id: clientId(), scope: SCOPE, ux_mode: 'popup', select_account: true,
        callback: r => (!r || r.error || !r.code) ? reject(new Error((r && (r.error_description || r.error)) || 'Izin Google ditolak.')) : resolve(r.code),
        error_callback: e => { const type = e && e.type; reject(new Error(type === 'popup_closed' ? 'Jendela izin Google ditutup sebelum selesai.' : type === 'popup_failed_to_open' ? 'Popup diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.' : 'Izin Google tidak diberikan.')); }
      });
      client.requestCode();
    });
  }
  // Perangkat lain di akun yang sama: bila Worker sudah menyimpan izin, cukup pakai itu (tanpa popup Google).
  async function adoptStored() {
    try {
      const j = await workerCall('/gcal/token', {});
      token = j.access_token; tokenExp = Date.now() + (Number(j.expires_in) || 3600) * 1000;
      await adoptAccount();
      write(K.srv, true);
      return true;
    } catch (e) { if (e.code === 'not_connected') return false; throw e; }
  }
  async function linkServer(force) {
    if (!force && await adoptStored()) return;
    const code = await getCode();
    const j = await workerCall('/gcal/connect', { code });
    token = j.access_token; tokenExp = Date.now() + (Number(j.expires_in) || 3600) * 1000;
    await adoptAccount();
    write(K.srv, true);
  }

  // Ambil email akun Google yang dipilih. Jika akunnya berbeda dari sebelumnya, kalender & riwayat kirim direset.
  async function adoptAccount() {
    let email = '';
    try {
      const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { authorization: 'Bearer ' + token } });
      if (r.ok) email = String((await r.json()).email || '').toLowerCase();
    } catch { /* email hanya untuk tampilan */ }
    const before = read(K.acct, '');
    if (email && before && email !== before) {
      // Ingat kalender akun lama, dan pulihkan kalender akun baru jika pernah dipakai di perangkat ini.
      const map = read(K.byAcct, {});
      if (read(K.cal, '')) map[before] = read(K.cal, '');
      write(K.byAcct, map);
      write(K.cal, map[email] || ''); write(K.hash, {}); write(K.last, 0);
    }
    if (email) write(K.acct, email);
  }

  async function gfetch(path, opt = {}, tries = 0) {
    const t = await getToken();
    const method = opt.method || 'GET';
    const res = await fetch(API + path, {
      method,
      headers: { authorization: 'Bearer ' + t, ...(opt.body ? { 'content-type': 'application/json' } : {}) },
      body: opt.body ? JSON.stringify(opt.body) : undefined
    });
    if (res.status === 204) return {};
    let json = null;
    try { json = await res.json(); } catch { /* tanpa isi */ }
    if (res.status === 401 && tries < 1) { token = ''; tokenExp = 0; return gfetch(path, opt, tries + 1); }
    const reason = json && json.error && json.error.errors && json.error.errors[0] && json.error.errors[0].reason || '';
    if ((res.status === 429 || (res.status === 403 && /ratelimit/i.test(reason))) && tries < 3) { await sleep(700 * (tries + 1)); return gfetch(path, opt, tries + 1); }
    if (!res.ok) {
      let msg = (json && json.error && json.error.message) || ('Google Calendar membalas ' + res.status);
      if (res.status === 403 && /not been used|disabled|accessNotConfigured/i.test(msg + reason)) msg = 'Google Calendar API belum diaktifkan di project Google Cloud-mu (lihat panduan).';
      const err = new Error(msg); err.status = res.status; throw err;
    }
    return json || {};
  }

  async function ensureCalendar() {
    let id = read(K.cal, '');
    if (id) {
      try { await gfetch('/calendars/' + encodeURIComponent(id)); return id; }
      catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
    }
    // Mencari kalender di daftar akun butuh izin yang lebih luas, jadi kalender langsung dibuat dan id-nya disimpan.
    const made = await gfetch('/calendars', { method: 'POST', body: { summary: 'Planner', description: 'Dibuat otomatis oleh aplikasi Planner', timeZone: tz() } });
    id = made.id;
    write(K.cal, id);
    return id;
  }

  const evId = id => 'pl' + Array.from(new TextEncoder().encode(String(id)), b => b.toString(16).padStart(2, '0')).join('');
  const dayAfter = date => { const [y, m, d] = date.split('-').map(Number); const dt = new Date(y, m - 1, d + 1); return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`; };
  const plusMinutes = (date, time, mins) => { const [y, m, d] = date.split('-').map(Number), [hh, mm] = time.split(':').map(Number); const dt = new Date(y, m - 1, d, hh, mm + mins); return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}:00`; };

  function toEvent(t) {
    const plan = t.targetPlanId && allPlans().find(p => p.id === t.targetPlanId);
    const lines = [];
    if (t.note) lines.push(String(t.note));
    if (t.shift) lines.push('Shift: ' + t.shift);
    if (t.priority) lines.push('Prioritas: ' + t.priority);
    if (plan) lines.push(`Kontribusi target: ${plan.title} +${Number(t.targetContribution) || 1} ${plan.unit || ''}`.trim());
    lines.push(t.done ? 'Status: selesai' : 'Status: belum selesai');
    const ev = {
      summary: (t.done ? '✓ ' : '') + String(t.title || '(tanpa judul)'),
      description: lines.join('\n'),
      extendedProperties: { private: { plannerTaskId: String(t.id) } },
      reminders: { useDefault: false, overrides: validTime(t.time) && !t.done ? [{ method: 'popup', minutes: 10 }] : [] }
    };
    if (validTime(t.time)) {
      ev.start = { dateTime: `${t.date}T${t.time}:00`, timeZone: tz() };
      const endT = typeof taskEnd === 'function' ? taskEnd(t) : '';
      ev.end = endT && endT > t.time ? { dateTime: `${t.date}T${endT}:00`, timeZone: tz() } : { dateTime: plusMinutes(t.date, t.time, DURATION), timeZone: tz() };
    } else {
      ev.start = { date: t.date };
      ev.end = { date: dayAfter(t.date) };
    }
    if (t.done) ev.colorId = '8';
    else if (t.priority === 'Tinggi') ev.colorId = '11';
    return ev;
  }

  async function upsert(cal, t) {
    const id = evId(t.id), base = '/calendars/' + encodeURIComponent(cal) + '/events', body = { ...toEvent(t), id, status: 'confirmed' };
    try { await gfetch(`${base}/${id}`, { method: 'PUT', body }); return; }
    catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
    try { await gfetch(base, { method: 'POST', body }); }
    catch (e) { if (e.status !== 409) throw e; await gfetch(`${base}/${id}`, { method: 'PUT', body }); }
  }

  async function removeEvent(cal, taskId) {
    try { await gfetch(`/calendars/${encodeURIComponent(cal)}/events/${evId(taskId)}`, { method: 'DELETE' }); }
    catch (e) { if (e.status !== 404 && e.status !== 410) throw e; }
  }

  async function pool(jobs, size) {
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(size, jobs.length) }, async () => { while (i < jobs.length) { const job = jobs[i++]; await job(); } }));
  }

  const signature = () => String(hashOf(JSON.stringify(allTasks().map(t => [t.id, t.title, t.date, t.time, t.endTime, t.done, t.note, t.priority, t.shift, t.targetPlanId, t.targetContribution]))));

  async function sync(manual) {
    if (busy) return;
    if (!configured()) { setNote('Isi googleClientId di firebase-config.js terlebih dahulu.'); return; }
    if (!manual && !tokenValid() && !serverLinked()) return;
    if (manual && serverMode() && !serverLinked()) {
      try { await linkServer(false); write(K.on, true); }
      catch (e) { setNote(e.message); if (typeof toast === 'function') toast(e.message); return; }
    }
    busy = true; setNote('Menyinkronkan ke Google Calendar…');
    try {
      const cal = await ensureCalendar();
      const from = new Date(); from.setDate(from.getDate() - 30);
      const minDate = `${from.getFullYear()}-${pad(from.getMonth() + 1)}-${pad(from.getDate())}`;
      const store = read(K.hash, {}), old = store.cal === cal && store.map ? store.map : {}, next = { ...old };
      const list = allTasks().filter(t => t && t.id && validDate(t.date) && t.date >= minDate);
      const present = new Set(allTasks().map(t => String(t.id)));
      let added = 0, removed = 0, unchanged = 0, failed = 0, lastError = null;
      const jobs = [];
      for (const t of list) {
        const h = hashOf(JSON.stringify(toEvent(t)));
        if (old[t.id] === h) { unchanged++; continue; }
        jobs.push(async () => { try { await upsert(cal, t); next[t.id] = h; added++; } catch (e) { failed++; lastError = e; } });
      }
      for (const id of Object.keys(old)) {
        if (!present.has(id)) jobs.push(async () => { try { await removeEvent(cal, id); delete next[id]; removed++; } catch (e) { failed++; lastError = e; } });
      }
      await pool(jobs, 4);
      write(K.hash, { cal, map: next });
      lastSig = signature();
      if (failed) { setNote(`${failed} item gagal: ${lastError && lastError.message}`); return; }
      write(K.last, Date.now());
      setNote(added || removed ? `Tersinkron · ${added} diperbarui, ${removed} dihapus` : 'Tersinkron · tidak ada perubahan');
    } catch (e) {
      console.error(e);
      setNote(e.message || 'Sinkronisasi Google Calendar gagal.');
    } finally { busy = false; refresh(); }
  }

  function schedule() {
    if (!read(K.on, false) || !(tokenValid() || serverLinked())) return;
    clearTimeout(debounce);
    debounce = setTimeout(() => sync(false), 4000);
  }

  const api = {
    async connect() {
      if (!configured()) { setNote('Isi googleClientId di firebase-config.js terlebih dahulu.'); return; }
      try {
        if (serverMode()) await linkServer(false); else await getToken(true);
      } catch (e) { setNote(e.message); if (typeof toast === 'function') toast(e.message); refresh(); return; }
      write(K.on, true);
      await sync(true);
    },
    async switchAccount() {
      if (!configured()) return;
      if (!serverMode()) {
        const old = token;
        try { if (old && window.google && google.accounts && google.accounts.oauth2) google.accounts.oauth2.revoke(old, () => {}); } catch { /* abaikan */ }
        token = ''; tokenExp = 0;
      }
      try {
        if (serverMode()) await linkServer(true); else await getToken(true);
      } catch (e) { setNote(e.message); if (typeof toast === 'function') toast(e.message); refresh(); return; }
      write(K.on, true);
      await sync(true);
    },
    sync: manual => sync(manual !== false),
    async check() {
      if (!serverMode()) { setNote('gcalWorkerUrl belum diisi di firebase-config.js.'); return; }
      setNote('Memeriksa Worker…');
      const parts = [];
      try {
        const r = await fetch(workerUrl() + '/gcal/health');
        const h = await r.json();
        parts.push(h.ready ? 'Worker siap' : 'Worker belum lengkap: ' + (h.missing || []).join(', '));
        if (h.originOk === false) parts.push('ALLOWED_ORIGIN di Worker (' + (h.allowedOrigins || []).join(', ') + ') tidak cocok dengan situs ini (' + location.origin + ')');
      } catch { setNote('Worker tidak terjangkau. Periksa gcalWorkerUrl dan pastikan Worker sudah di-deploy dengan kode terbaru.'); return; }
      try { await workerCall('/gcal/token', {}); parts.push('izin Google tersimpan di Worker'); }
      catch (e) { parts.push(e.code === 'not_connected' ? 'izin Google belum tersimpan (tekan Hubungkan)' : e.code === 'unauthorized' ? 'akun Planner tidak diizinkan (periksa GCAL_ALLOWED_UIDS)' : e.message); }
      parts.push('status di perangkat ini: ' + (serverLinked() ? 'tersambung' : 'belum tersambung'));
      setNote(parts.join(' · '));
    },
    async disconnect() {
      if (serverMode() && read(K.srv, false)) { try { await workerCall('/gcal/disconnect', {}); } catch (e) { console.error(e); } write(K.srv, false); }
      try { if (token && window.google && google.accounts && google.accounts.oauth2) google.accounts.oauth2.revoke(token, () => {}); } catch { /* abaikan */ }
      token = ''; tokenExp = 0; write(K.on, false); setNote('Terputus. Event yang sudah dibuat tetap ada di kalender "Planner".');
    },
    panelHTML() {
      const e = typeof esc === 'function' ? esc : s => String(s);
      if (!configured()) return `<div class="telegram-connect"><div class="telegram-heading">Google Calendar <span>Belum diatur</span></div><p>Isi <code>googleClientId</code> di <code>firebase-config.js</code> (lihat PANDUAN_GOOGLE_CALENDAR.md) agar tugas bisa dikirim ke Google Calendar.</p></div>`;
      const on = !!read(K.on, false), last = read(K.last, 0), acct = read(K.acct, '');
      const linked = serverLinked(), status = !on ? 'Belum terhubung' : (linked || tokenValid()) ? 'Terhubung' : 'Perlu izin ulang';
      const lastText = on && last ? `<p class="sync-foot">Terakhir tersinkron: ${e(new Date(last).toLocaleString('id-ID'))}</p>` : '';
      const buttons = on
        ? `<div class="gcal-actions"><button class="sync-primary gcal-main-action" type="button" onclick="PlannerGCal.sync(true)"${busy ? ' disabled' : ''}>${(linked || tokenValid()) ? 'Sinkronkan sekarang' : 'Pulihkan koneksi & sinkronkan'}</button><div class="gcal-secondary-actions"><button class="sync-secondary" type="button" onclick="PlannerGCal.switchAccount()">Ganti akun Google</button><button class="sync-secondary" type="button" onclick="PlannerGCal.check()">Periksa koneksi</button><button class="sync-danger" type="button" onclick="PlannerGCal.disconnect()">Putuskan koneksi</button></div></div>`
        : `<div class="gcal-actions"><button class="sync-primary gcal-main-action" type="button" onclick="PlannerGCal.connect()">Hubungkan Google Calendar</button>${serverMode() ? '<div class="gcal-secondary-actions"><button class="sync-secondary" type="button" onclick="PlannerGCal.check()">Periksa koneksi</button></div>' : ''}</div>`;
      return `<div class="telegram-connect gcal-card"><div class="telegram-heading"><span class="gcal-title">Google Calendar</span><span>${e(status)}</span></div><p class="gcal-description">Tugas dikirim ke kalender "Planner" di akun Google yang kamu pilih (satu arah: Planner → Google Calendar).${serverMode() ? ' Hubungkan sekali saja. Izin disimpan di Worker dan diperbarui otomatis; perangkat lain yang masuk ke akun Planner yang sama dapat menggunakannya tanpa persetujuan Google berulang.' : ' Izin Google berlaku sekitar 1 jam. Isi <code>gcalWorkerUrl</code> di firebase-config.js agar cukup memberi izin sekali (lihat PANDUAN_GOOGLE_CALENDAR.md).'}${on && acct ? `<span class="gcal-account">Akun Google: <b>${e(acct)}</b></span>` : ''}</p>${buttons}${note ? `<p class="sync-foot gcal-note">${e(note)}</p>` : ''}${lastText}</div>`;
    },
    _debug: { evId, toEvent }
  };
  window.PlannerGCal = api;

  // Kirim otomatis setelah ada perubahan selama izin Google masih berlaku.
  const hook = () => {
    const s = window.PlannerSync;
    if (!s || s.__gcalHooked || typeof s.changed !== 'function') return false;
    const original = s.changed.bind(s);
    s.changed = (...args) => { const r = original(...args); schedule(); return r; };
    s.__gcalHooked = true;
    return true;
  };
  if (!hook()) setTimeout(hook, 500);
  // Mode Worker: setelah akun Planner masuk, token Google diambil otomatis dan sinkronisasi berjalan tanpa tindakan apa pun.
  (() => {
    let tries = 0;
    const wait = setInterval(() => {
      tries++;
      if (window.firebase && firebase.apps && firebase.apps.length) {
        clearInterval(wait);
        firebase.auth().onAuthStateChanged(async u => {
          if (u && serverMode() && !serverLinked()) {
            // Worker mungkin sudah menyimpan izin (browser baru, data situs terhapus, atau sebelumnya memakai izin 1 jam).
            try { if (await adoptStored()) write(K.on, true); } catch (e) { console.warn('Pemulihan Google Calendar:', e.message); }
          }
          if (u && serverLinked() && read(K.on, false)) setTimeout(() => sync(false), 1500);
          refresh();
        });
      } else if (tries > 40) clearInterval(wait);
    }, 500);
  })();
  setInterval(() => { if (read(K.on, false) && (tokenValid() || serverLinked()) && !busy && signature() !== lastSig) sync(false); }, 60000);
})();
