'use strict';
(() => {
  const DELETED_KEY = 'my-planner.deleted.v1';
  let auth = null, db = null, user = null, unsubscribe = null, telegramChatId = '', linkCode = '', plannerReady = false;
  let state = 'Lokal · belum terhubung', timer = null, revision = 0;

  const configReady = () => {
    const c = window.PLANNER_FIREBASE_CONFIG;
    return !!(window.firebase && c && c.apiKey && !c.apiKey.startsWith('GANTI_') && c.projectId && !c.projectId.startsWith('GANTI_') && c.appId && !c.appId.startsWith('GANTI_'));
  };
  const readDeleted = () => {
    try { return JSON.parse(localStorage.getItem(DELETED_KEY) || '{}') || {}; } catch { return {}; }
  };
  const readLocal = () => ({
    tasks: (typeof tasks !== 'undefined' && Array.isArray(tasks) ? tasks : []).map(t => ({ ...t, updatedAt: Number(t.updatedAt) || 0 })),
    plans: (typeof plans !== 'undefined' && Array.isArray(plans) ? plans : []).map(p => ({ ...p, updatedAt: Number(p.updatedAt) || 0 })),
    routines: (typeof routines !== 'undefined' && Array.isArray(routines) ? routines : []).map(r => ({ ...r, updatedAt: Number(r.updatedAt) || 0 })),
    deleted: readDeleted()
  });
  const cleanState = s => ({ tasks: Array.isArray(s?.tasks) ? s.tasks : [], plans: Array.isArray(s?.plans) ? s.plans : [], routines: Array.isArray(s?.routines) ? s.routines : [], deleted: s?.deleted && typeof s.deleted === 'object' ? s.deleted : {} });
  const saveLocal = s => {
    s = cleanState(s);
    if (typeof tasks !== 'undefined') tasks = s.tasks;
    if (typeof plans !== 'undefined') plans = s.plans;
    if (typeof routines !== 'undefined') routines = s.routines;
    localStorage.setItem('rencana.tasks.v1', JSON.stringify(s.tasks));
    localStorage.setItem('planner.plans.v1', JSON.stringify(s.plans));
    localStorage.setItem('planner.routines.v1', JSON.stringify(s.routines));
    localStorage.setItem(DELETED_KEY, JSON.stringify(s.deleted));
    try { if (typeof window.render === 'function') window.render(); } catch (e) { console.error('Tampilan tugas gagal dirender', e); }
    try { if (typeof window.renderPlans === 'function') window.renderPlans(); } catch (e) { console.error('Tampilan target gagal dirender', e); }
    try { if (typeof window.renderRoutines === 'function') window.renderRoutines(); } catch (e) { console.error('Tampilan rutinitas gagal dirender', e); }
  };
  const merge = (left, right) => {
    left = cleanState(left); right = cleanState(right);
    const tasks = [], plans = [], routines = [], deleted = {};
    for (const collection of ['tasks','plans','routines']) {
    const ids = new Set([...left[collection].map(t => t.id), ...right[collection].map(t => t.id), ...Object.keys(left.deleted), ...Object.keys(right.deleted)]);
    const merged = collection === 'tasks' ? tasks : collection === 'plans' ? plans : routines;
    for (const id of ids) {
      const a = left[collection].find(t => t.id === id), b = right[collection].find(t => t.id === id);
      const da = Number(left.deleted[id]) || 0, db = Number(right.deleted[id]) || 0;
      const winner = !a ? b : !b ? a : (Number(a.updatedAt) || 0) >= (Number(b.updatedAt) || 0) ? a : b;
      const taskTime = winner ? Number(winner.updatedAt) || 0 : 0;
      const deletedAt = Math.max(da, db);
      if (deletedAt >= taskTime && deletedAt > 0) deleted[id] = deletedAt;
      else if (winner) merged.push(winner);
    }
    }
    tasks.sort((a, b) => String(a.date).localeCompare(String(b.date)) || String(a.id).localeCompare(String(b.id)));
    return { tasks, plans, routines, deleted };
  };
  const signature = s => JSON.stringify(cleanState(s), (k, v) => v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v).sort().reduce((o, key) => (o[key] = v[key], o), {}) : v);
  const updateUI = () => {
    const label = document.getElementById('syncButtonLabel'), button = document.getElementById('syncButton'), panel = document.getElementById('syncPanel');
    if (label) label.textContent = user ? (state.includes('Tersinkron') ? 'Tersinkron' : state.includes('Menyimpan') ? 'Menyimpan…' : 'Akun tersambung') : (configReady() ? 'Sinkronisasi' : 'Lokal');
    if (button) { button.classList.toggle('connected', !!user && state.includes('Tersinkron')); button.classList.toggle('pending', !!user && (state.includes('Menyimpan') || state.includes('menunggu'))); }
    if (panel && document.getElementById('syncModal')?.classList.contains('open')) panel.innerHTML = panelHTML();
  };
  const setState = value => { state = value; updateUI(); };
  const panelHTML = () => {
    const statusClass = user && state.includes('Tersinkron') ? 'sync-state ok' : 'sync-state';
    const status = `<div class="${statusClass}"><i></i>${esc(state)}${user ? ` · ${esc(user.email || '')}` : ''}</div>`;
    if (!configReady()) return `<div class="sync-panel"><h2 id="syncTitle">Sinkronisasi lintas perangkat</h2><p>Masuk dengan akun email yang sama di setiap perangkat. Tugas dan target bertingkat akan disimpan di Firebase dan diperbarui otomatis.</p>${status}<div class="sync-config-note"><b>Perlu penyiapan Firebase satu kali.</b><br>Isi <code>firebase-config.js</code> dengan konfigurasi Web App Firebase, aktifkan Email/Password dan Firestore, lalu terbitkan aturan di <code>firestore.rules</code>. Aplikasi tetap bisa dipakai secara lokal sampai penyiapan selesai.</div><p class="sync-foot">Untuk sinkronisasi, buka situs melalui HTTPS (misalnya GitHub Pages), bukan file HTML lokal.</p></div>`;
    if (!user) return `<div class="sync-panel"><h2 id="syncTitle">Sinkronisasi lintas perangkat</h2><p>Masuk dengan email dan kata sandi yang sama di perangkat lain untuk melihat tugas dan target yang sama.</p>${status}<form class="sync-form" onsubmit="event.preventDefault();PlannerSync.authenticate(this,'login')"><input class="sync-field" type="email" name="email" placeholder="Email" autocomplete="username" required><input class="sync-field" type="password" name="password" placeholder="Kata sandi (minimal 6 karakter)" autocomplete="current-password" required><div class="sync-actions"><button class="sync-primary" type="submit">Masuk</button><button class="sync-secondary" type="button" onclick="PlannerSync.authenticate(this.form,'signup')">Buat akun</button></div></form><p class="sync-foot">Data di perangkat ini tetap tersimpan. Saat pertama kali masuk, tugas dan target lokal akan digabungkan ke akun.</p></div>`;
    const username=String(window.PLANNER_FIREBASE_CONFIG?.telegramBotUsername||'').replace(/^@/,''),botReady=username&&!username.startsWith('GANTI_');
    const telegram=`<div class="telegram-connect"><div class="telegram-heading">Telegram <span>${telegramChatId?'Terhubung':'Belum terhubung'}</span></div><p>Kirim daftar tugas sebagai pesan biasa, lalu minta Planner mengirim gambar PNG harian atau mingguan.</p><button class="sync-secondary" type="button" onclick="PlannerSync.createTelegramLink()">${telegramChatId?'Tautkan ulang Telegram':'Hubungkan bot Telegram'}</button>${linkCode?`<div class="telegram-link-code"><small>Kode tautan sekali pakai (berlaku 10 menit)</small><code>${esc(linkCode)}</code>${botReady?`<a href="https://t.me/${encodeURIComponent(username)}?start=${encodeURIComponent(linkCode)}" target="_blank" rel="noopener">Buka bot Planner ↗</a>`:`<span>Di bot, kirim: link ${esc(linkCode)}</span>`}</div>`:''}${telegramChatId?'<p class="sync-foot">Untuk melepas tautan, kirim “putuskan telegram” ke bot.</p>':''}</div>`;
    return `<div class="sync-panel"><h2 id="syncTitle">Sinkronisasi aktif</h2><p>Perangkat yang masuk ke akun ini menggunakan tugas dan target bertingkat yang sama.</p>${status}<div class="sync-user"><b>Akun</b>${esc(user.email || 'Firebase')}</div>${telegram}${window.PlannerGCal ? window.PlannerGCal.panelHTML() : ''}<button class="sync-secondary" style="width:100%;margin-top:14px" onclick="PlannerSync.signOut()">Keluar dari akun</button><p class="sync-foot">Tugas lokal tetap ada setelah keluar. Untuk sinkronisasi, buka situs melalui HTTPS.</p></div>`;
  };
  const displayName = () => {
    if (!user) return '';
    const names = (window.PLANNER_FIREBASE_CONFIG || {}).memberNames || {};
    if (names[user.uid]) return String(names[user.uid]).slice(0, 40);
    if (user.displayName) return String(user.displayName).slice(0, 40);
    const local = String(user.email || '').split('@')[0];
    return local ? local.charAt(0).toUpperCase() + local.slice(1, 40) : '';
  };
  const docRef = () => db.collection('users').doc(user.uid).collection('planner').doc('main');
  const connect = () => {
    if (!user || !db) return;
    plannerReady = false;
    if (unsubscribe) unsubscribe();
    setState('Menyambungkan…');
    let first = true;
    unsubscribe = docRef().onSnapshot(async snap => {
      try {
        const local = readLocal();
        if (first) {
          first = false;
          telegramChatId = snap.exists ? String(snap.data().telegramChatId || '') : '';
          const cloud = snap.exists ? cleanState(snap.data().state) : { tasks: [], deleted: {} };
          const merged = merge(local, cloud);
          saveLocal(merged);
          if (!snap.exists || signature(merged) !== signature(cloud)) await docRef().set({ state: merged, updatedAt: firebase.firestore.FieldValue.serverTimestamp(), telegramChatId, ownerName: displayName(), partnerName: (writtenPartnerName = partnerRawName()) });
          plannerReady = true;
          if (snap.exists && String(snap.data().ownerName || '') !== displayName()) queueSave();
        } else if (snap.exists) {
          plannerReady = true;
          telegramChatId = String(snap.data().telegramChatId || '');
          const cloud = cleanState(snap.data().state), merged = merge(local, cloud);
          if (signature(merged) !== signature(local)) saveLocal(merged);
          if (signature(merged) !== signature(cloud)) queueSave();
        }
        setState(navigator.onLine ? 'Tersinkron' : 'Offline · perubahan menunggu jaringan');
      } catch (e) { console.error(e); setState('Gagal membaca data cloud: ' + String((e && e.message) || e).slice(0, 90)); }
    }, e => { console.error(e); setState('Gagal tersambung · periksa aturan Firebase'); });
  };
  const queueSave = () => {
    if (!user || !db) return;
    revision++;
    clearTimeout(timer);
    setState(navigator.onLine ? 'Menyimpan perubahan…' : 'Offline · perubahan menunggu jaringan');
    const currentRevision = revision;
    timer = setTimeout(async () => {
      try {
        const local = readLocal();
        const result = await db.runTransaction(async tx => {
          const ref = docRef(), snap = await tx.get(ref);
          const cloud = snap.exists ? cleanState(snap.data().state) : { tasks: [], deleted: {} };
          const next = merge(local, cloud);
          const chatId = snap.exists ? String(snap.data().telegramChatId || '') : telegramChatId;
          tx.set(ref, { state: next, updatedAt: firebase.firestore.FieldValue.serverTimestamp(), telegramChatId: chatId, ownerName: displayName(), partnerName: (writtenPartnerName = partnerRawName()) });
          return { state: next, chatId };
        });
        telegramChatId = result.chatId;
        if (currentRevision === revision) saveLocal(result.state);
        else queueSave();
        setState(navigator.onLine ? 'Tersinkron' : 'Offline · perubahan menunggu jaringan');
        } catch (e) { console.error(e); setState('Gagal menyimpan · periksa koneksi'); }
    }, 350);
  };
  // ---- Layar masuk: aplikasi baru terbuka setelah login email + kata sandi ----
  const authMessages = { 'auth/invalid-credential':'Email atau kata sandi salah.', 'auth/wrong-password':'Email atau kata sandi salah.', 'auth/user-not-found':'Email atau kata sandi salah.', 'auth/invalid-email':'Format email tidak valid.', 'auth/too-many-requests':'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.', 'auth/network-request-failed':'Koneksi internet bermasalah.', 'auth/user-disabled':'Akun ini dinonaktifkan.' };
  const gateEl = () => document.getElementById('loginGate');
  const gateMsg = (text, ok) => { const m = document.getElementById('loginGateMsg'); if (m) { m.textContent = text || ''; m.style.color = ok ? 'var(--green)' : '#c0392b'; } };
  const buildGate = () => {
    if (gateEl()) return gateEl();
    const style = document.createElement('style');
    style.textContent = '#loginGate{position:fixed;inset:0;z-index:99999;background:var(--bg,#f7f6f2);color:var(--ink,#20251f);display:flex;align-items:center;justify-content:center;padding:20px;font-family:inherit}#loginGate .lg-card{width:100%;max-width:380px;background:var(--paper,#fff);border:1px solid var(--line,#e9e9e2);border-radius:18px;padding:26px 22px;box-shadow:var(--shadow,0 12px 36px #0001)}#loginGate h1{margin:0 0 6px;font-size:22px}#loginGate p{margin:0 0 16px;color:var(--muted,#888e83);font-size:13px;line-height:1.5}#loginGate input{width:100%;box-sizing:border-box;margin:0 0 10px;padding:12px;border:1px solid var(--line,#e9e9e2);border-radius:10px;background:transparent;color:inherit;font:inherit}#loginGate button.lg-main{width:100%;border:0;border-radius:10px;padding:12px;background:var(--green,#d49828);color:#101622;font:inherit;font-weight:700;cursor:pointer}#loginGate button.lg-link{background:none;border:0;color:var(--green,#477b5e);font:inherit;font-size:13px;margin-top:12px;cursor:pointer;padding:0}#loginGateMsg{min-height:18px;margin-top:10px;font-size:13px}';
    document.head.appendChild(style);
    const el = document.createElement('div');
    el.id = 'loginGate';
    document.body.appendChild(el);
    return el;
  };
  const showGate = mode => {
    const el = buildGate();
    el.style.display = 'flex';
    if (mode === 'loading') { el.innerHTML = '<div class="lg-card"><h1>Planner</h1><p>Memeriksa sesi masuk…</p></div>'; return; }
    el.innerHTML = '<div class="lg-card"><h1>Masuk ke Planner</h1><p>Gunakan email dan kata sandi akunmu untuk membuka Planner.</p><form onsubmit="event.preventDefault();PlannerSync.gateLogin(this)"><input type="email" name="email" placeholder="Email" autocomplete="username" required><input type="password" name="password" placeholder="Kata sandi" autocomplete="current-password" required><button class="lg-main" type="submit">Masuk</button></form><div id="loginGateMsg" role="status"></div><button class="lg-link" type="button" onclick="PlannerSync.gateReset(this.parentNode.querySelector(\'form\'))">Lupa kata sandi?</button></div>';
  };
  const hideGate = () => { const el = gateEl(); if (el) el.style.display = 'none'; };

  // ---- Tampilan gabungan: planner sendiri (bisa diedit) + planner pasangan (hanya lihat) ----
  let partnerUnsub = null, partnerData = null, partnerState = 'idle', scope = 'all', writtenPartnerName = '';
  const partnerUid = () => {
    const ids = ((window.PLANNER_FIREBASE_CONFIG || {}).memberUids || []).map(String);
    if (!user || !ids.includes(user.uid)) return '';
    return ids.find(id => id && !id.startsWith('GANTI_') && id !== user.uid) || '';
  };
  const partnerRawName = () => {
    const names = (window.PLANNER_FIREBASE_CONFIG || {}).memberNames || {};
    return String(names[partnerUid()] || (partnerData && partnerData.ownerName) || '').slice(0, 40);
  };
  const partnerName = () => {
    const names = (window.PLANNER_FIREBASE_CONFIG || {}).memberNames || {};
    return names[partnerUid()] || (partnerData && partnerData.ownerName) || 'Pasangan';
  };
  const myName = () => displayName() || 'Saya';
  const partnerTasks = () => Array.isArray(partnerData && partnerData.state && partnerData.state.tasks) ? partnerData.state.tasks.map(t => ({ ...t, __p: true, __name: partnerName() })) : [];
  const partnerPlans = () => Array.isArray(partnerData && partnerData.state && partnerData.state.plans) ? partnerData.state.plans : [];
  const partnerPlansHTML = () => {
    if (partnerState === 'error') return '<div class="plan-empty">Target pasangan belum bisa dibaca. Periksa Firestore Rules dan UID di firebase-config.js.</div>';
    if (partnerState === 'missing') return '<div class="plan-empty">' + esc(partnerName()) + ' belum menyimpan data di cloud.</div>';
    const list = partnerPlans(), taskList = partnerTasks();
    if (!list.length) return '<div class="plan-empty">' + esc(partnerName()) + ' belum punya target.</div>';
    const kids = p => list.filter(x => x.parentId === p.id);
    const cm = window.PlannerCarry ? window.PlannerCarry.compute(list, taskList) : null;
    const actual = p => cm && p.periodType === 'day' && cm.has(p.id) ? cm.get(p.id).final : Number(p.actual || 0) + taskList.filter(t => t.done && t.targetPlanId === p.id && t.date === p.periodStart).reduce((sum, t) => sum + (Number(t.targetContribution) || 1), 0);
    const pct = p => { const k = kids(p); const n = k.length ? k.reduce((sum, c) => sum + c.target * pct(c) / 100, 0) / p.target * 100 : actual(p) / p.target * 100; return Math.max(0, Math.min(100, n || 0)); };
    const node = (p, depth) => { const k = kids(p), v = pct(p); return '<article class="plan-card ro ' + (depth ? 'child' : '') + '"><div class="plan-head"><div><div class="plan-name">' + esc(String(p.title || '')) + '</div><div class="plan-meta">' + pType(p.periodType) + ' · ' + pLabel(p) + '</div></div></div><div class="plan-progress"><div class="progress-bar"><i style="width:' + v + '%"></i></div><b>' + Math.round(v) + '%</b></div><div class="plan-amount">' + (k.length ? 'Capaian target turunan' : 'Capaian ' + actual(p).toLocaleString('id-ID')) + ' · target ' + Number(p.target).toLocaleString('id-ID') + ' ' + esc(String(p.unit || '')) + '</div>' + k.map(c => node(c, depth + 1)).join('') + '</article>'; };
    return list.filter(p => !p.parentId).sort((x, y) => String(x.periodStart).localeCompare(String(y.periodStart))).map(p => node(p, 0)).join('');
  };
  const ensureScopeStyle = () => {
    if (document.getElementById('scopeStyle')) return;
    const st = document.createElement('style');
    st.id = 'scopeStyle';
    st.textContent = '#scopeBar{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 14px}#scopeBar button{border:1px solid var(--line,#e9e9e2);background:transparent;color:inherit;border-radius:99px;padding:6px 13px;font:inherit;font-size:13px;cursor:pointer}#scopeBar button.on{background:var(--green,#d49828);border-color:var(--green,#d49828);color:#101622}#scopeBar .sb-warn{color:var(--orange,#e5a16e);font-size:12px}.owner-chip{display:inline-block;margin-left:8px;padding:1px 8px;border-radius:99px;font-size:11px;font-weight:700;vertical-align:middle}.owner-chip.me{background:var(--pale,#eaf2eb);color:var(--green,#477b5e)}.owner-chip.partner{background:rgba(229,161,110,.18);color:var(--orange,#c9803f)}.task.ro{opacity:.85;background:rgba(229,161,110,.06)}.task.ro .check{cursor:default;opacity:.7}.owner-head{font-weight:700;font-size:13px;margin:16px 0 8px}.owner-head.partner{color:var(--orange,#c9803f)}.plan-card.ro{border-style:dashed}';
    document.head.appendChild(st);
  };
  const renderScopeBar = () => {
    let bar = document.getElementById('scopeBar');
    if (!partnerUid()) { if (bar) bar.remove(); return; }
    ensureScopeStyle();
    if (!bar) {
      const anchor = document.querySelector('.mode-tabs');
      if (!anchor) return;
      bar = document.createElement('div');
      bar.id = 'scopeBar';
      anchor.insertAdjacentElement('afterend', bar);
    }
    const opts = [['all', 'Semua'], ['me', 'Saya · ' + myName()], ['partner', partnerName() + ' · hanya lihat']];
    const warn = partnerState === 'error' ? '<span class="sb-warn">Planner pasangan belum bisa dibaca (periksa Firestore Rules).</span>' : partnerState === 'missing' ? '<span class="sb-warn">' + esc(partnerName()) + ' belum menyimpan data di cloud.</span>' : '';
    bar.innerHTML = opts.map(o => '<button type="button" class="' + (scope === o[0] ? 'on' : '') + '" onclick="PlannerSync.setScope(\'' + o[0] + '\')">' + esc(o[1]) + '</button>').join('') + warn;
  };
  const refreshViews = () => {
    renderScopeBar();
    try { if (typeof window.render === 'function') window.render(); } catch (e) { console.error('Tampilan tugas gagal dirender', e); }
    try { if (typeof window.renderPlans === 'function') window.renderPlans(); } catch (e) { console.error('Tampilan target gagal dirender', e); }
  };
  const stopPartner = () => { if (partnerUnsub) partnerUnsub(); partnerUnsub = null; partnerData = null; partnerState = 'idle'; };
  const startPartner = () => {
    stopPartner();
    const uid = partnerUid();
    if (!uid || !db) return;
    partnerState = 'loading';
    partnerUnsub = db.collection('users').doc(uid).collection('planner').doc('main').onSnapshot(snap => {
      partnerData = snap.exists ? snap.data() : null;
      partnerState = snap.exists ? 'ok' : 'missing';
      refreshViews();
      if (plannerReady && partnerRawName() && partnerRawName() !== writtenPartnerName) queueSave();
    }, e => { console.error(e); partnerData = null; partnerState = 'error'; refreshViews(); });
  };

  const api = {
    refreshUI() { updateUI(); },
    initialize() {
      updateUI();
      if (!configReady()) return;
      showGate('loading');
      try {
        if (!firebase.apps.length) firebase.initializeApp(window.PLANNER_FIREBASE_CONFIG);
        auth = firebase.auth(); db = firebase.firestore();
        auth.onAuthStateChanged(next => {
          user = next;
          if (user) { hideGate(); connect(); renderScopeBar(); startPartner(); }
          else { stopPartner(); renderScopeBar(); refreshViews(); showGate('form'); plannerReady = false; telegramChatId = ''; if (unsubscribe) unsubscribe(); unsubscribe = null; setState('Belum masuk · tugas tersimpan lokal'); }
        });
      } catch (e) { console.error(e); hideGate(); setState('Konfigurasi Firebase perlu diperiksa'); }
    },
    async gateLogin(form) {
      if (!auth) return;
      const email = form.elements.email.value.trim(), password = form.elements.password.value;
      gateMsg('Masuk…', true);
      try { await auth.signInWithEmailAndPassword(email, password); }
      catch (e) { console.error(e); gateMsg(authMessages[e.code] || 'Tidak dapat masuk. Periksa email dan kata sandi.'); }
    },
    async gateReset(form) {
      if (!auth) return;
      const email = form.elements.email.value.trim();
      if (!email) { gateMsg('Isi email dulu, lalu tekan “Lupa kata sandi?”.'); return; }
      try { await auth.sendPasswordResetEmail(email); gateMsg('Tautan atur ulang kata sandi dikirim ke email tersebut (jika terdaftar).', true); }
      catch (e) { console.error(e); gateMsg(authMessages[e.code] || 'Tidak dapat mengirim tautan. Coba lagi.'); }
    },
    changed() { queueSave(); },
    partnerTaskList() { return partnerUid() ? partnerTasks() : []; },
    setScope(v) { scope = v; refreshViews(); },
    scopeTasks(own) {
      if (!partnerUid()) return own;
      return scope === 'me' ? own : scope === 'partner' ? partnerTasks() : own.concat(partnerTasks());
    },
    chip(t) {
      if (!partnerUid()) return '';
      return t.__p ? '<span class="owner-chip partner">' + esc(String(t.__name)) + '</span>' : '<span class="owner-chip me">' + esc(myName()) + '</span>';
    },
    decoratePlans() {
      const root = document.getElementById('planRootList');
      if (!root || !partnerUid()) return;
      ensureScopeStyle();
      const own = root.innerHTML;
      let html = '';
      if (scope !== 'partner') html += '<div class="owner-head">Target saya · ' + esc(myName()) + '</div>' + own;
      if (scope !== 'me') html += '<div class="owner-head partner">Target ' + esc(partnerName()) + ' · hanya lihat</div>' + partnerPlansHTML();
      root.innerHTML = html;
    },
    remove(id) { const deleted = readDeleted(); deleted[id] = Date.now(); localStorage.setItem(DELETED_KEY, JSON.stringify(deleted)); queueSave(); },
    open() { document.getElementById('syncModal').classList.add('open'); updateUI(); },
    close() { document.getElementById('syncModal').classList.remove('open'); },
    async authenticate(form, mode) {
      if (!auth) { toast('Firebase belum dikonfigurasi'); return; }
      const email = form.elements.email.value.trim(), password = form.elements.password.value;
      if (password.length < 6) { toast('Kata sandi minimal 6 karakter'); return; }
      setState(mode === 'signup' ? 'Membuat akun…' : 'Masuk…');
      try {
        if (mode === 'signup') await auth.createUserWithEmailAndPassword(email, password);
        else await auth.signInWithEmailAndPassword(email, password);
        setState('Akun tersambung · memuat tugas…');
      } catch (e) {
        const messages = { 'auth/email-already-in-use':'Email sudah terdaftar. Silakan masuk.', 'auth/invalid-email':'Format email tidak valid.', 'auth/weak-password':'Kata sandi minimal 6 karakter.', 'auth/invalid-credential':'Email atau kata sandi salah.', 'auth/network-request-failed':'Koneksi internet bermasalah.' };
        setState(messages[e.code] || 'Tidak dapat masuk · periksa konfigurasi Firebase');
        toast(messages[e.code] || 'Tidak dapat masuk. Periksa konfigurasi Firebase.');
      }
    },
    async createTelegramLink() {
      if(!user||!db){toast('Masuk ke akun Firebase terlebih dahulu');return;}
      if(!plannerReady){toast('Tunggu sampai data Planner selesai tersambung');return;}
      try{
        const bytes=crypto.getRandomValues(new Uint8Array(24));linkCode=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
        await db.collection('plannerTelegramLinkCodes').doc(linkCode).set({uid:user.uid,createdAt:firebase.firestore.FieldValue.serverTimestamp(),expiresAt:firebase.firestore.Timestamp.fromDate(new Date(Date.now()+10*60*1000))});
        updateUI();
      }catch(e){console.error(e);toast('Tidak dapat membuat tautan. Periksa Firestore Rules.');}
    },
    async signOut() { if (auth) { clearTimeout(timer); await auth.signOut(); toast('Keluar dari akun sinkronisasi'); } }
  };
  window.PlannerSync = api;
  document.addEventListener('click', e => { if (e.target.id === 'syncModal') api.close(); });
  window.addEventListener('online', () => { if (user) queueSave(); });
  window.addEventListener('offline', () => { if (user) setState('Offline · perubahan menunggu jaringan'); });
})();
