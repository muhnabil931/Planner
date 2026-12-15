# Analisis AI — pemasangan (gratis, Cloudflare Workers AI)

Tab **✦ Analisis AI** menampilkan ringkasan angka (dihitung di browser) lalu meminta AI menulis analisis dan saran. AI berjalan di **Cloudflare Workers AI** lewat Worker yang sudah kamu pakai untuk Telegram dan Google Calendar: tanpa kunci API, tanpa kartu kredit, dan data tidak keluar dari Cloudflare.

**Batas gratis:** 10.000 "neuron" per hari di paket Workers Free (satu analisis sekitar 350 neuron dengan model bawaan, jadi kira-kira 28 analisis per hari). Bila jatah habis, AI berhenti dengan pesan "Jatah gratis AI hari ini sudah habis" dan bisa dipakai lagi besok pukul 07.00 WIB (00:00 UTC). Selama kamu tetap di paket **Workers Free**, tidak ada tagihan; Cloudflare hanya menagih bila kamu sendiri pindah ke paket Workers Paid.

## 1. Pasang binding Workers AI
Pilih salah satu:
- **Dashboard:** Workers & Pages → `planner-telegram-worker` → **Settings → Bindings → Add → Workers AI**, isi *Variable name* dengan `AI` (huruf besar), simpan.
- **Wrangler:** `wrangler.toml` di paket ini sudah berisi blok `[ai] binding = "AI"`. Cukup `npx wrangler deploy`.

## 2. Isi daftar UID yang boleh memakai AI
Tambahkan secret `AI_ALLOWED_UIDS` berisi UID Firebase yang diizinkan, dipisah koma tanpa spasi (UID kamu dan pasangan ada di `memberUids` pada `firebase-config.js`):

```
npx wrangler secret put AI_ALLOWED_UIDS
```

Atau lewat dashboard: Settings → Variables and Secrets → Add (tipe Secret). Ini wajib agar orang lain yang membuat akun di Firebase-mu tidak menghabiskan jatah AI-mu. (Bila kosong tetapi `GCAL_ALLOWED_UIDS` sudah ada, daftar itu yang dipakai.)

Opsional: variabel `AI_MODEL` untuk mengganti model (bawaan `@cf/meta/llama-3.3-70b-instruct-fp8-fast`). Model lebih ringan seperti `@cf/meta/llama-3.1-8b-instruct-fp8-fast` memberi jatah harian jauh lebih banyak, dengan kualitas tulisan lebih sederhana. Daftar model: developers.cloudflare.com/workers-ai/models.

(Cadangan: bila binding AI tidak dipasang tetapi secret `GEMINI_API_KEY` ada, Worker memakai Google Gemini.)

## 3. Deploy ulang Worker
Salin `telegram-worker.js` terbaru ke Worker lalu deploy (`npx wrangler deploy`). Cek di browser: `https://<worker-kamu>/ai/health` harus menampilkan `"ready":true` dan `"provider":"cloudflare-workers-ai"`.

## 4. Unggah ulang situs
Unggah `index.html`, `planner-features.js`, `ai-analisis.js`, `firebase-sync.js`, dan `sw.js` ke GitHub. Buka Planner, masuk ke akun lewat tombol Sinkronisasi, lalu buka tab Analisis AI.

## Yang dikirim ke AI
Judul tugas, jam, shift, prioritas, status selesai, nama target, dan angka target/capaian pada rentang yang dipilih (maksimal 80 tugas dan 60 target). Email dan kata sandi tidak dikirim.

# Target harian tersinkron (kelebihan terbawa)

Semua target harian di bawah satu target tahunan dihitung sebagai satu deret waktu. Bila capaian suatu hari melebihi targetnya, kelebihan itu mengisi target hari-hari berikutnya (lintas pekan dan bulan) sampai habis. Contoh: target 10 halaman/hari, Selasa membaca 60 halaman → Selasa, Rabu, Kamis, Jumat masing-masing terpenuhi 10 dan sisa 20 mengalir ke Senin–Selasa pekan depan. Kekurangan tidak dibawa ke hari lain. Sisa di hari terakhir deret tetap tercatat di hari itu agar total pekan, bulan, dan tahun tidak berkurang. Aturan yang sama dipakai di aplikasi, tampilan target pasangan, dan progres di bot Telegram.
