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
    deleted: readDeleted()
  });
  const cleanState = s => ({ tasks: Array.isArray(s?.tasks) ? s.tasks : [], plans: Array.isArray(s?.plans) ? s.plans : [], deleted: s?.deleted && typeof s.deleted === 'object' ? s.deleted : {} });
  const saveLocal = s => {
    s = cleanState(s);
    if (typeof tasks !== 'undefined') tasks = s.tasks;
    if (typeof plans !== 'undefined') plans = s.plans;
    localStorage.setItem('rencana.tasks.v1', JSON.stringify(s.tasks));
    localStorage.setItem('planner.plans.v1', JSON.stringify(s.plans));
    localStorage.setItem(DELETED_KEY, JSON.stringify(s.deleted));
    if (typeof window.render === 'function') window.render();
    if (typeof window.renderPlans === 'function') window.renderPlans();
  };
  const merge = (left, right) => {
    left = cleanState(left); right = cleanState(right);
    const tasks = [], plans = [], deleted = {};
    for (const collection of ['tasks','plans']) {
    const ids = new Set([...left[collection].map(t => t.id), ...right[collection].map(t => t.id), ...Object.keys(left.deleted), ...Object.keys(right.deleted)]);
    const merged = collection === 'tasks' ? tasks : plans;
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
    return { tasks, plans, deleted };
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
    return `<div class="sync-panel"><h2 id="syncTitle">Sinkronisasi aktif</h2><p>Perangkat yang masuk ke akun ini menggunakan tugas dan target bertingkat yang sama.</p>${status}<div class="sync-user"><b>Akun</b>${esc(user.email || 'Firebase')}</div>${telegram}<button class="sync-secondary" style="width:100%;margin-top:14px" onclick="PlannerSync.signOut()">Keluar dari akun</button><p class="sync-foot">Tugas lokal tetap ada setelah keluar. Untuk sinkronisasi, buka situs melalui HTTPS.</p></div>`;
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
          if (!snap.exists || signature(merged) !== signature(cloud)) await docRef().set({ state: merged, updatedAt: firebase.firestore.FieldValue.serverTimestamp(), telegramChatId });
          plannerReady = true;
        } else if (snap.exists) {
          plannerReady = true;
          telegramChatId = String(snap.data().telegramChatId || '');
          const cloud = cleanState(snap.data().state), merged = merge(local, cloud);
          if (signature(merged) !== signature(local)) saveLocal(merged);
          if (signature(merged) !== signature(cloud)) queueSave();
        }
        setState(navigator.onLine ? 'Tersinkron' : 'Offline · perubahan menunggu jaringan');
      } catch (e) { console.error(e); setState('Gagal membaca data cloud'); }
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
          tx.set(ref, { state: next, updatedAt: firebase.firestore.FieldValue.serverTimestamp(), telegramChatId: chatId });
          return { state: next, chatId };
        });
        telegramChatId = result.chatId;
        if (currentRevision === revision) saveLocal(result.state);
        else queueSave();
        setState(navigator.onLine ? 'Tersinkron' : 'Offline · perubahan menunggu jaringan');
        } catch (e) { console.error(e); setState('Gagal menyimpan · periksa koneksi'); }
    }, 350);
  };
  const api = {
    initialize() {
      updateUI();
      if (!configReady()) return;
      try {
        if (!firebase.apps.length) firebase.initializeApp(window.PLANNER_FIREBASE_CONFIG);
        auth = firebase.auth(); db = firebase.firestore();
        auth.onAuthStateChanged(next => {
          user = next;
          if (user) connect();
          else { plannerReady = false; telegramChatId = ''; if (unsubscribe) unsubscribe(); unsubscribe = null; setState('Belum masuk · tugas tersimpan lokal'); }
        });
      } catch (e) { console.error(e); setState('Konfigurasi Firebase perlu diperiksa'); }
    },
    changed() { queueSave(); },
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
