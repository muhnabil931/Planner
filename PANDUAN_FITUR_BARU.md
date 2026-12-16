# Fitur baru Planner: tema navy-emas, ikon baru, rutinitas, timer fokus, cadangan, review mingguan

## A. Berkas yang harus dipasang

**1. Situs (GitHub Pages).** Unggah ke repositori, timpa yang lama:
`index.html`, `planner-features.js`, `firebase-sync.js`, `ai-analisis.js`, `sw.js`, `manifest.json`, `icon.svg`, `apple-touch-icon.png`, folder `icons/` (3 gambar), dan **berkas baru** `rutinitas.js`, `fokus.js`, `cadangan.js`.
Tunggu 1–2 menit, lalu muat ulang paksa (Ctrl+Shift+R). Di HP: tutup aplikasi lalu buka lagi sekali atau dua kali. Agar **ikon baru** muncul di layar utama, hapus aplikasi Planner lama lalu pasang ulang dari browser.

**2. Worker Cloudflare.** Tempel isi `telegram-worker.js` yang baru ke Worker lalu **Deploy**. Secret yang sudah ada tidak berubah.
- Binding Workers AI: **Settings → Bindings → Add → Workers AI**, isi *Variable name* dengan `AI` (huruf besar).
- Secret `AI_ALLOWED_UIDS` berisi UID kamu dan pasangan, dipisah koma (lihat `PANDUAN_ANALISIS_AI.md`).
- Binding KV `GCAL_KV` (yang sudah dipakai untuk Google Calendar) juga dipakai untuk mengingat chat mana yang ikut review mingguan.
- **Cron Trigger untuk review mingguan:** Worker → **Settings → Triggers (Trigger Events) → Cron Triggers → Add**, isi `0 12 * * 0` (Minggu 12:00 UTC = 19:00 WIB). Atau jalankan `npx wrangler deploy`; `wrangler.toml` di paket ini sudah memuatnya.
- Jika memakai `npx wrangler deploy`, pastikan semua binding (AI, GCAL_KV) tertulis di `wrangler.toml`, karena Wrangler bisa menimpa binding yang hanya diatur di dashboard. Jika deploy lewat tempel kode di dashboard, binding di dashboard aman.

**3. Firestore Rules.** Tidak ada perubahan; tidak perlu diterbitkan ulang.

## B. Cara memakai

**Tema dan ikon.** Warna diambil dari ikon: navy `#202b3e` dan emas `#d49828`, tanpa putih murni. Ikon aplikasi, favicon, dan ikon layar utama memakai gambar buku agenda yang kamu kirim.

**Rutinitas** (tab baru).
- *Tugas berulang:* contoh “Lari pagi, Senin–Jumat, 06:00”. Tugas dibuat otomatis untuk 14 hari ke depan setiap Planner dibuka, ditandai ↻. Mengubah aturan ikut mengubah tugas mendatang yang belum selesai. Menghapus satu tugas hasil pengulangan membuatnya tidak muncul lagi. *Jeda* menghentikan pembuatan tugas baru tanpa menghapus yang ada.
- *Templat:* paket tugas yang diterapkan sekali tekan ke tanggal mana pun. Tulis satu tugas per baris (`06:30 Olahraga`, `Shift Sore:` lalu tugasnya, `#tinggi` untuk prioritas), atau tekan **Simpan agenda hari ini** untuk membuat templat dari agenda yang sudah ada.
- Aturan dan templat ikut tersinkron antar perangkat.

**Timer fokus.** Tombol **▶ Fokus** di setiap tugas. Pilih 15, 25, 45, 60 menit atau isi sendiri. Timer tetap akurat walau tab ditutup atau halaman dimuat ulang, membunyikan nada dan notifikasi saat selesai, dan menawarkan istirahat 5 atau 15 menit. Menit fokus tercatat di tugas (⏱ 25 mnt fokus), tampil di kartu **Waktu fokus** (hari ini, minggu ini, grafik per hari), dan ikut dianalisis AI. Sesi yang dihentikan sebelum 30 detik tidak dicatat.

**Cadangan data** (tombol **⬇ Cadangan** di header; titik emas muncul bila sudah lebih dari 7 hari tanpa cadangan).
- *Unduh cadangan (.json)* berisi semua tugas, target, dan rutinitas.
- *Pulihkan:* pilih berkas, lihat ringkasannya, lalu **Gabungkan** (aman: menambah yang belum ada dan memakai versi terbaru bila sama) atau **Timpa semua** (mengganti seluruh data; yang tidak ada di berkas ikut terhapus).
- *Ekspor .csv* untuk Excel atau Google Sheets, termasuk menit fokus.

**Review mingguan lewat Telegram.** Setiap Minggu pukul 19.00 WIB, bot mengirim ringkasan 7 hari terakhir yang disusun AI: tugas selesai, fokus, kepatuhan rutinitas, status target, dan tiga langkah pekan depan.
- Chat otomatis ikut setelah kamu mengirim pesan apa pun ke bot (mis. “review mingguan”) sekali setelah Worker diperbarui.
- Perintah bot: `review mingguan` (minta sekarang), `matikan review mingguan`, `aktifkan review mingguan`.
- Memakai jatah gratis Workers AI. Bila jatah hari itu habis, bot mengirim pemberitahuan singkat, dan kamu bisa meminta ulang besok setelah 07.00 WIB.
- Tanpa KV, isi variabel `REVIEW_CHAT_IDS` dengan ID chat Telegram (dipisah koma).

## C. Cek cepat setelah pemasangan
1. Buka Planner: warna navy-emas, ikon baru di tab browser, tombol Cadangan di header.
2. Tab Rutinitas: buat satu tugas berulang; tugasnya muncul di Agenda dengan tanda ↻.
3. Tekan ▶ Fokus pada satu tugas, mulai 15 menit, lalu hentikan setelah lebih dari 30 detik: menit tercatat.
4. Kirim “review mingguan” ke bot Telegram: ringkasan datang dalam beberapa detik.
5. Buka `https://<worker-kamu>/ai/health`: `"ready":true`.
