# Google Calendar: masuk sekali, tersambung terus

Dengan pengaturan ini, kamu cukup menghubungkan Google Calendar **satu kali**. Setelah itu Planner mengambil izin sendiri setiap kali dibutuhkan, di perangkat mana pun yang sudah masuk ke akun Planner, sampai kamu menekan **Putuskan** atau mencabut izinnya di akun Google.

Cara kerjanya: Google memberi izin jangka panjang (*refresh token*) sekali saja. Izin itu disimpan di Cloudflare Worker (KV), tidak di browser. Browser hanya menerima token pendek (sekitar 1 jam) dari Worker dan meminta yang baru secara otomatis. Worker hanya melayani akun Planner yang sedang masuk.

Tanpa langkah ini Planner tetap berjalan seperti sebelumnya, tetapi izin Google habis tiap sekitar 1 jam dan harus diberikan lagi.

## 1. Google Cloud Console

Pakai project Google Cloud yang sama dengan client ID di `firebase-config.js` (`googleClientId`).

1. **APIs & Services → Library**: aktifkan **Google Calendar API**.
2. **Google Auth Platform → Audience** (atau OAuth consent screen): atur **Publishing status** ke **In production**. Jika dibiarkan *Testing*, Google membatalkan izin jangka panjang setiap 7 hari.
   - Saat pertama kali menyetujui akan muncul peringatan "Google hasn't verified this app". Pilih **Advanced → Go to … (unsafe)**. Untuk pemakaian pribadi ini normal.
3. **Clients**: buka OAuth client bertipe **Web application** yang dipakai `googleClientId`.
   - **Authorized JavaScript origins** harus memuat alamat situsmu, misalnya `https://NAMAKAMU.github.io` (tanpa garis miring dan tanpa folder).
   - Redirect URI tidak perlu diisi.
   - Salin **Client secret** dari halaman client ini. Jangan menaruhnya di GitHub.

## 2. Cloudflare

1. **Storage & databases → KV → Create**: buat namespace bernama `planner-gcal`.
2. Buka Worker Planner → **Settings → Bindings → Add → KV namespace**. Isi *Variable name* `GCAL_KV` dan pilih namespace tadi.
3. **Settings → Variables and Secrets**, tambahkan:
   - Variable `GOOGLE_CLIENT_ID`: sama dengan `googleClientId`.
   - **Secret** `GOOGLE_CLIENT_SECRET`: client secret dari langkah 1.3.
   - Variable `ALLOWED_ORIGIN` (disarankan): `https://NAMAKAMU.github.io`.
   - Variable `GCAL_ALLOWED_UIDS` (disarankan): UID akunmu dan pasangan dipisah koma. Dengan ini hanya kalian berdua yang bisa memakai endpoint ini.
4. Deploy ulang Worker dengan `telegram-worker.js` terbaru.

Jika Worker kamu dipasang dengan `wrangler deploy`, tambahkan juga binding ke `wrangler.toml` karena wrangler dapat menghapus binding yang hanya dibuat di dashboard:

```toml
[[kv_namespaces]]
binding = "GCAL_KV"
id = "ID_NAMESPACE_KV_KAMU"
```

## 3. firebase-config.js

Tambahkan satu baris (alamat Worker yang berakhir `.workers.dev`):

```js
gcalWorkerUrl: "https://NAMA-WORKER.AKUN.workers.dev",
```

Unggah file itu ke GitHub, lalu muat ulang Planner dengan Ctrl+Shift+R.

## 4. Menghubungkan

1. Buka Planner, masuk ke akun, tekan tombol **Sinkronisasi**.
2. Pada bagian Google Calendar tekan **Hubungkan Google Calendar** dan setujui.
3. Jika muncul pesan *"Google belum mengirim izin jangka panjang…"*, tekan **Hubungkan Google Calendar** sekali lagi. Ini terjadi bila izin pernah diberikan sebelumnya. Worker sudah mencabut izin lama otomatis supaya pemberian kedua menghasilkan izin jangka panjang.
4. Selesai. Mulai sekarang buka Planner di perangkat mana pun dan tugas dikirim ke kalender **Planner** tanpa izin ulang.

Untuk perangkat lain: masuk ke akun Planner yang sama, lalu tekan **Hubungkan Google Calendar** sekali di perangkat itu. Karena izinnya sudah tersimpan di Worker, tidak ada popup Google dan tidak perlu menyetujui lagi.

## 5. Memutus

- Tombol **Putuskan** di Planner: mencabut izin dan menghapusnya dari Worker. Event yang sudah ada tetap di kalender "Planner".
- Atau cabut di https://myaccount.google.com/permissions. Planner akan menampilkan permintaan hubungkan ulang.

## 6. Jam mulai dan selesai di Google Calendar

Event memakai jam mulai dan selesai tugas. Jika jam selesai kosong, Planner memakai jam mulai planning berikutnya di hari yang sama (maksimal 4 jam; planning terakhir hari itu diberi 1 jam). Jika planning ditambah atau diubah, jam selesai di kalender ikut menyesuaikan pada sinkronisasi berikutnya.

## Masalah umum

| Pesan | Penyebab dan tindakan |
|---|---|
| Worker belum diatur untuk Google Calendar | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, atau binding `GCAL_KV` belum ada di Worker. |
| Worker tidak terjangkau | `gcalWorkerUrl` salah, atau `ALLOWED_ORIGIN` tidak sama dengan alamat situsmu. |
| Akun Planner tidak dikenali | Belum masuk ke Planner, atau UID tidak ada di `GCAL_ALLOWED_UIDS`. |
| Izin Google sudah dicabut atau kedaluwarsa | Izin dicabut di akun Google, atau status consent screen masih *Testing* lebih dari 7 hari. Hubungkan ulang. |
| redirect_uri_mismatch / origin_mismatch | Alamat situs belum ada di **Authorized JavaScript origins**. |
| Google Calendar API belum diaktifkan | Aktifkan Calendar API di project yang sama. |

## Periksa koneksi

Tombol **Periksa koneksi** di kartu Google Calendar (menu Sinkronisasi) menampilkan dalam satu baris: apakah Worker siap (secret dan KV lengkap), apakah `ALLOWED_ORIGIN` cocok, apakah izin Google sudah tersimpan di Worker, dan apakah perangkat ini sudah tersambung. Gunakan ini lebih dulu jika izin masih diminta berulang.

Saat kamu masuk ke Planner, jika Worker sudah menyimpan izin tetapi perangkat ini belum tahu (browser baru, data situs terhapus, atau sebelumnya memakai izin 1 jam), Planner menyambungkannya sendiri tanpa popup dan langsung sinkron.

