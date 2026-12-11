// Isi dengan konfigurasi Web App dari Firebase Console > Project settings.
// Nilai konfigurasi Web Firebase bukan kredensial rahasia; akses data tetap
window.PLANNER_FIREBASE_CONFIG = {
  apiKey: "AIzaSyCgEa5VuYcDed1aNisqCR6OavMGegkm94I",
  authDomain: "daily-tracker-d8f08.firebaseapp.com",
  projectId: "daily-tracker-d8f08",
  appId: "1:595771950065:web:8433e46e2fadeb1cc17a50",
  telegramBotUsername: "plannerbersama_bot",
  // Client ID OAuth Google (untuk sinkronisasi Google Calendar). Cara membuatnya: PANDUAN_GOOGLE_CALENDAR.md
  googleClientId: "595771950065-59cd9ijjrphb3etj5l48j68ro42kb4nv.apps.googleusercontent.com",
  // UID kedua akun (Firebase Console > Authentication > Users): akunmu dan akun pasangan.
  // Dipakai agar masing-masing bisa MELIHAT planner yang lain (tanpa mengedit).
  memberUids: ["iaLlQgeE90O5kcRkAT75x1E4CX32", "SeWM8ggCMua8dMlYwdlb1XzcSjo1"],
  // Opsional: nama tampilan per UID, misalnya { "UID_AKUN": "Ayah", "UID_PASANGAN": "Bunda" }
  memberNames: { "iaLlQgeE90O5kcRkAT75x1E4CX32": "mass", "SeWM8ggCMua8dMlYwdlb1XzcSjo1": "adekk" },
  // Worker menyimpan izin jangka panjang; browser tidak perlu meminta izin berulang.
  gcalWorkerUrl: "https://planner.muhn931.workers.dev",
};
