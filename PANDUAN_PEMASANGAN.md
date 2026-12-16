# Planner — panduan GitHub, Firebase, Cloudflare, dan Telegram

Paket ini berisi situs Planner, sinkronisasi cloud lintas perangkat, bot Telegram baru untuk memasukkan daftar tugas, dan unduhan Planner sebagai gambar PNG. Situs statis dipasang di GitHub Pages; Firebase menyimpan data; Cloudflare Worker meneri
ma webhook Telegram.

## Isi paket

- `index.html` dan `planner-features.js` — antarmuka Planner, edit/hapus, serta target tahunan hingga harian.
- `firebase-config.js` dan `firebase-sync.js` — login, sinkronisasi perangkat, dan tautan bot Telegram.
- `firestore.rules` — aturan akses Firebase.
- `telegram-worker.js` dan `wrangler.toml` — Worker Telegram untuk Cloudflare.
- `ai-analisis.js` — tab Analisis AI (lihat `PANDUAN_ANALISIS_AI.md`).
- `rutinitas.js`, `fokus.js`, `cadangan.js` — tugas berulang dan templat, timer fokus, cadangan data (lihat `PANDUAN_FITUR_BARU.md`).
- Panduan ini.

## 1. Siapkan Firebase

1. Buka [Firebase Console](https://console.firebase.google.com/) lalu buat atau pilih proyek.
2. Tambahkan aplikasi **Web** di pengaturan proyek. Salin nilai `apiKey`, `authDomain`, `projectId`, dan `appId` ke `firebase-config.js`.
3. Buat bot Telegram baru melalui [@BotFather](https://t.me/BotFather), pilih username bot, lalu masukkan username tersebut tanpa `@` pada `telegramBotUsername` di `firebase-config.js`.
4. Di Firebase Console → **Authentication → Sign-in method**, aktifkan **Email/Password**.
5. Buat **Cloud Firestore** dengan database `(default)`.
6. Di Authentication → Users, buat akun khusus untuk Worker (email dan kata sandi khusus; jangan gunakan kata sandi akun pribadi). Catat **UID** akun ini.
7. Di `firestore.rules`, ganti `GANTI_DENGAN_UID_AKUN_WORKER` dengan UID tersebut, lalu terbitkan aturan.

**Jika Firebase yang sama dipakai laporan keuangan:** jangan tempel seluruh `firestore.rules` Planner di atas aturan lama. Pertahankan aturan laporan keuangan, lalu gabungkan fungsi `plannerTelegramWorker`, `workerMappedTo`, dan blok `match` Planner ke dalam `match /databases/{database}/documents` yang sudah ada. Mengganti seluruh aturan dapat memutus akses aplikasi keuangan.

Konfigurasi Web Firebase memang dibaca oleh situs di browser. Jangan pernah memasukkan token Telegram atau kata sandi akun Worker ke file konfigurasi yang diunggah ke GitHub.

## 2. Pasang situs di GitHub Pages

1. Buat repositori GitHub. Salin **isi folder paket** ke root repositori, supaya `index.html` berada langsung di root.
2. Isi `firebase-config.js` dengan konfigurasi Web App dan username bot.
3. Pastikan `firestore.rules` sudah memakai UID Worker yang benar. Jika proyek Firebase dipakai bersama laporan keuangan, unggah aturan gabungan yang mempertahankan aturan lama.
4. Di repositori GitHub, buka **Settings → Pages**, pilih branch dan folder root untuk menerbitkan situs.
5. Tambahkan domain GitHub Pages ke Firebase Authentication → **Settings → Authorized domains** jika Firebase memintanya.

Gunakan alamat situs HTTPS tersebut saat membuka Planner. Halaman lokal `file://` tetap dapat menyimpan data lokal, tetapi tidak dapat menghubungkan Firebase atau Telegram.

## 3. Deploy bot baru ke Cloudflare Workers

1. Di Cloudflare, buka **Workers & Pages → Create → Worker**, lalu buat Worker bernama misalnya `planner-telegram-worker`.
2. Buka **Edit code**, ganti kode contoh dengan seluruh isi `telegram-worker.js`, lalu **Deploy**.
3. Pada **Settings → Variables and Secrets**, tambahkan variables:
   - `FIREBASE_PROJECT_ID` — nilai `projectId` dari Firebase.
   - `FIREBASE_API_KEY` — nilai `apiKey` dari Firebase.
4. Tambahkan sebagai **Secrets** (bukan variables biasa):
   - `FIREBASE_BOT_EMAIL` — email akun Worker di Firebase Authentication.
   - `FIREBASE_BOT_PASSWORD` — kata sandi akun khusus Worker.
   - `TELEGRAM_BOT_TOKEN` — token privat dari BotFather untuk bot baru.
   - `TELEGRAM_WEBHOOK_SECRET` — teks acak berisi huruf, angka, garis bawah, atau tanda hubung.
5. Tekan **Deploy** lagi setelah mengisi secrets. Catat URL Worker yang berakhir dengan `.workers.dev`.

Jangan menaruh secrets di GitHub, file `telegram-worker.js`, atau chat ini. Telegram mengirim pembaruan bot melalui HTTPS webhook dan mendukung header rahasia webhook; Worker memeriksa header tersebut sebelum memproses pesan ([Telegram Bot API](https://core.telegram.org/bots/api#setwebhook)).

### Daftarkan webhook Telegram

Atur webhook satu kali agar Telegram meneruskan pesan ke URL Worker. Jalankan PowerShell secara lokal dan masukkan URL, token bot, serta secret yang sama dengan Cloudflare:

```powershell
$workerUrl = Read-Host "URL Worker Cloudflare"
$botToken = Read-Host "Token bot Telegram"
$webhookSecret = Read-Host "TELEGRAM_WEBHOOK_SECRET dari Cloudflare"
$body = @{
  url = $workerUrl
  secret_token = $webhookSecret
  allowed_updates = @("message")
} | ConvertTo-Json -Compress
Invoke-RestMethod -Method Post -Uri "https://api.telegram.org/bot$botToken/setWebhook" -ContentType "application/json" -Body $body
Remove-Variable workerUrl, botToken, webhookSecret, body
```

Simpan token hanya di secret Cloudflare dan input PowerShell lokal. Jangan kirim token ke siapa pun.

## 4. Tautkan Telegram dan masukkan rencana

1. Buka situs HTTPS dan masuk atau buat akun Planner. Akun yang sama digunakan di setiap perangkat.
2. Buka **Sinkronisasi → Hubungkan bot Telegram**. Tekan **Buka bot Planner**; Telegram akan membuka chat pribadi dan mengirim token tautan sekali pakai. Token berlaku 10 menit.
3. Setelah bot mengonfirmasi tautan, kirim tugas sebagai teks biasa. Slash command tidak dibutuhkan untuk memasukkan tugas.

Contoh pesan:

```text
Besok
Shift Pagi:
- Review proposal jam 09.30
Shift Sore:
- Kirim laporan jam 15.00 #tinggi
Shift Malam:
- Siapkan agenda besok

Jumat, 12 Desember 2026:
- Siapkan presentasi
- Telepon dokter #rendah
```

Setiap bullet atau baris menjadi satu tugas. Tanggal yang dapat dipakai: `hari ini`, `besok`, `lusa`, nama hari (misalnya `Jumat` atau `Senin depan`), `5 Desember 2026`, `05/12/2026`, dan `2026-12-05`. Tanggal tanpa tahun memakai tahun mendatang berikutnya jika tanggalnya sudah lewat. Jika tanggal tidak disebutkan, Planner memakai hari ini. Untuk mengelompokkan tugas, tulis judul `Shift Pagi`, `Shift Sore`, atau `Shift Malam` pada baris sendiri (atau awali daftar dengan `Pagi:`, `Sore:`, atau `Malam:`). Jam dapat ditulis `09:30`, `09.30`, `jam 9 pagi`, atau `3 sore`. Jika jam diisi, shift mengikuti jam tersebut; jika jam kosong, shift mengikuti judul shift. Jam tanpa tanggal tetap memakai tanggal yang aktif di pesan, atau hari ini jika tidak disebutkan. Batas shift: Pagi 00.01–11.59, Sore 12.00–16.59, Malam 17.00–00.00. Prioritas bawaan **Sedang**; tambahkan `#tinggi` atau `#rendah` untuk mengubahnya. Satu pesan dapat memuat sampai 30 tugas.

Bot akan mengirim rangkuman tanggal, shift, jam, judul, dan prioritas. Balas **ya** untuk menyimpan seluruh daftar atau **batal** untuk membatalkan. Konfirmasi berlaku 10 menit. Pemahaman bahasa menggunakan pola tanggal, jam, dan daftar yang didukung di Worker; tanggal tidak valid akan ditolak agar tidak diam-diam masuk ke hari yang salah.

## 5. Unduh Planner sebagai PNG di Telegram

Kirim salah satu pesan berikut ke bot:

- `unduh planner hari ini`
- `unduh planner besok`
- `unduh planner minggu ini`
- `unduh planner 05/12/2026`
- `unduh planner 01/12/2026 sampai 07/12/2026`

Bot mengirim gambar PNG yang menampilkan tugas per tanggal dan per shift, termasuk jam, status selesai, dan prioritas. Satu gambar dibatasi maksimal 14 hari dan 50 tugas; untuk daftar lebih panjang, unduh beberapa rentang. Gambar dikirim ke chat pribadi bot agar dapat disimpan atau diteruskan. Telegram menyediakan metode `sendPhoto` untuk mengirim foto ke chat ([Telegram Bot API](https://core.telegram.org/bots/api#sendphoto)).

## Privasi dan batas penggunaan

- Bot menolak pesan di grup; gunakan chat pribadi agar daftar Planner tidak terlihat anggota grup.
- Akun dan kata sandi Worker hanya dipakai oleh Cloudflare Worker untuk mengakses Firestore melalui aturan Firebase. Jangan gunakan akun pribadi.
- Tautan Telegram memakai token sekali pakai dan kedaluwarsa setelah 10 menit. Untuk melepas bot, kirim `putuskan telegram` ke bot.
- File `firestore.rules` dalam paket ini adalah aturan lengkap untuk proyek Planner baru. Untuk Firebase bersama aplikasi lain, gabungkan aturannya dan jangan menghapus blok lain.
- Aturan tanggal dan daftar bersifat eksplisit, bukan AI percakapan bebas. Bot menampilkan semua tugas untuk dikonfirmasi sebelum menyimpan.

## Rujukan resmi

- [Telegram deep links](https://core.telegram.org/bots/features#deep-linking)
- [Telegram Bot API: setWebhook](https://core.telegram.org/bots/api#setwebhook)
- [Telegram Bot API: sendPhoto](https://core.telegram.org/bots/api#sendphoto)
- [Firebase: kondisi Cloud Firestore Security Rules](https://firebase.google.com/docs/firestore/security/rules-conditions)
- [Cloudflare Workers: runtime APIs](https://developers.cloudflare.com/workers/runtime-apis/)

## 6. Perencanaan bertingkat dan progres

Di tab **Target bertingkat**, buat target tahunan lalu tambahkan target bulanan, mingguan, dan harian dari tombol pada setiap target. Setiap target memiliki angka sasaran, satuan, dan capaian saat ini. Target turunan memakai satuan yang diwarisi dari induknya.

Hubungkan agenda ke target harian dari formulir tambah/edit tugas, lalu tentukan nilai kontribusinya. Saat tugas terkait ditandai selesai, kontribusinya otomatis ditambahkan ke capaian target harian. Membuka kembali atau menghapus tugas akan mengurangi progres itu kembali. Persentase target di atasnya dihitung dari progres target turunannya dibandingkan sasaran induk. Target dan agenda dapat diedit atau dihapus; menghapus target induk juga menghapus seluruh turunannya.

Target disimpan bersama tugas dalam dokumen Planner Firebase sehingga tetap ikut tersinkron lintas perangkat. Worker Telegram yang sudah terpasang mempertahankan target tersebut ketika menambahkan tugas.

## 7. Catat realisasi melalui chat Telegram

Kirim pesan biasa, tanpa slash command:

```text
Realisasi hari ini:
- Belajar bahasa Inggris 30 menit
- Olahraga selesai
```

Worker mencocokkan setiap baris dengan planning pada tanggal tersebut, lalu meminta konfirmasi. Balas **ya** untuk menandai planning selesai dan memperbarui progres target harian serta seluruh induknya; balas **batal** untuk membatalkan. Jika sebuah baris tidak cocok atau hasilnya ambigu, bot tidak akan mencatat baris itu dan akan meminta nama planning yang lebih jelas. Nilai dan satuan dalam pesan (contoh `30 menit`) memperbarui kontribusi jika sesuai dengan satuan target harian. Pesan `Realisasi hari ini` tanpa daftar akan menampilkan agenda tanggal tersebut sebagai panduan.

## 8. Progres target yang berjalan seiring realisasi

- **Di aplikasi:** setiap tugas yang ditautkan ke target harian menampilkan chip `◎ nama target · +nilai satuan · persen`. Saat tugas dicentang, muncul pesan progres berantai (harian → mingguan → bulanan → tahunan). Kartu **Target berjalan** di samping agenda menampilkan semua target yang aktif hari ini. Kartu di tab **Target bertingkat** menampilkan status jadwal (Di depan jadwal, Sesuai jalur, atau Tertinggal), sisa target, dan jumlah tugas yang sudah terealisasi.
- **Di Telegram:** balasan setelah Anda menjawab **ya** pada realisasi memuat progres tiap tingkat target, sisa target, dan status jadwal. Perubahan ini ada di `telegram-worker.js`, jadi worker harus dipasang ulang (`wrangler deploy`) agar berlaku.
- Status jadwal membandingkan persentase capaian dengan porsi waktu yang sudah lewat pada periode itu. Target harian tidak diberi status jadwal.

## 9. Jam mulai dan selesai planning

- **Di Planner:** form tugas punya kolom **Mulai** dan **Selesai**. Isi keduanya untuk waktu yang tepat. Jika **Selesai** dikosongkan, jam selesai otomatis mengikuti jam mulai planning berikutnya di hari yang sama (maksimal 4 jam; planning terakhir mendapat 1 jam). Daftar tugas menampilkan rentang seperti `09:00–10:30` dan tanda *otomatis* bila jam selesai tidak diisi.
- **Di Telegram:** tulis jam mulai saja (`Review proposal jam 09.30`) atau rentang: `Rapat 09.00-10.30`, `Belajar jam 9 sampai jam 11`, `Olahraga jam 6 pagi - 7 pagi`, `Kerja 14.00 s/d 16.30`. Angka seperti `5-10 halaman` tidak dianggap jam. Jika hanya jam mulai yang ditulis, bot menjelaskan bahwa jam selesai mengikuti planning berikutnya.
- **Google Calendar:** event memakai jam yang sama. Lihat `PANDUAN_GOOGLE_CALENDAR.md` untuk login sekali tanpa izin ulang.
- Setelah mengganti `telegram-worker.js`, deploy ulang Worker.

## 10. Capaian bergulir ke target utama

Capaian dihitung dalam satuan aslinya tanpa dibatasi 100% per turunan. Target induk memakai yang lebih besar antara catatan capaian induk itu sendiri dan jumlah capaian turunannya. Contoh: target pekan 60 halaman, rencana Senin 15, tetapi hari Senin sudah selesai 60. Target pekan langsung 100%, lalu ikut menambah target bulanan dan tahunan. Aturan yang sama berlaku di aplikasi dan di balasan Telegram.

