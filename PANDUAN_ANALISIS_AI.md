# Analisis AI — pemasangan

Tab **✦ Analisis AI** menampilkan ringkasan angka (dihitung di browser) lalu meminta AI menulis analisis dan saran. Browser tidak pernah memegang kunci API: permintaan lewat Cloudflare Worker yang sudah kamu pakai untuk Telegram dan Google Calendar.

## 1. Buat kunci API
Buat kunci di [console.anthropic.com](https://console.anthropic.com/) → API keys. Pemakaian ditagih per analisis (model bawaan `claude-haiku-5-5`, murah dan cepat).

## 2. Isi secret di Worker
Di folder proyek (atau lewat Cloudflare Dashboard → Worker → Settings → Variables and Secrets):

```
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put AI_ALLOWED_UIDS
```

`AI_ALLOWED_UIDS` = daftar UID Firebase yang boleh memakai fitur ini, dipisah koma. Wajib diisi agar orang lain yang membuat akun di Firebase-mu tidak bisa memakai kunci AI-mu. UID kamu dan pasangan ada di `memberUids` pada `firebase-config.js`. (Bila `AI_ALLOWED_UIDS` kosong tetapi `GCAL_ALLOWED_UIDS` sudah ada, daftar itu yang dipakai.)

Opsional: `AI_MODEL` (variabel biasa) untuk mengganti model, misalnya `claude-sonnet-5-5` bila ingin analisis yang lebih dalam.

## 3. Deploy ulang Worker
Salin `telegram-worker.js` terbaru ke Worker lalu deploy (`npx wrangler deploy`). Cek di browser: `https://<worker-kamu>/ai/health` harus menampilkan `"ready":true`.

## 4. Unggah ulang situs
Unggah `index.html`, `planner-features.js`, `ai-analisis.js`, `firebase-sync.js`, dan `sw.js` ke GitHub. Buka Planner, masuk ke akun lewat tombol Sinkronisasi, lalu buka tab Analisis AI.

## Yang dikirim ke AI
Judul tugas, jam, shift, prioritas, status selesai, nama target, dan angka target/capaian pada rentang yang dipilih (maksimal 80 tugas dan 60 target). Email dan kata sandi tidak dikirim.

# Target harian tersinkron (kelebihan terbawa)

Semua target harian di bawah satu target tahunan dihitung sebagai satu deret waktu. Bila capaian suatu hari melebihi targetnya, kelebihan itu mengisi target hari-hari berikutnya (lintas pekan dan bulan) sampai habis. Contoh: target 10 halaman/hari, Selasa membaca 60 halaman → Selasa, Rabu, Kamis, Jumat masing-masing terpenuhi 10 dan sisa 20 mengalir ke Senin–Selasa pekan depan. Kekurangan tidak dibawa ke hari lain. Sisa di hari terakhir deret tetap tercatat di hari itu agar total pekan, bulan, dan tahun tidak berkurang. Aturan yang sama dipakai di aplikasi, tampilan target pasangan, dan progres di bot Telegram.
