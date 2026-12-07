// Isi dengan konfigurasi Web App dari Firebase Console > Project settings.
// Nilai konfigurasi Web Firebase bukan kredensial rahasia; akses data tetap
window.PLANNER_FIREBASE_CONFIG = {
  apiKey: "AIzaSyCgEa5VuYcDed1aNisqCR6OavMGegkm94I",
  authDomain: "daily-tracker-d8f08.firebaseapp.com",
  projectId: "daily-tracker-d8f08",
  appId: "1:595771950065:web:8433e46e2fadeb1cc17a50",
  telegramBotUsername: "plannerbersama_bot",
  // UID kedua akun (Firebase Console > Authentication > Users): akunmu dan akun pasangan.
  // Dipakai agar masing-masing bisa MELIHAT planner yang lain (tanpa mengedit).
  memberUids: ["MutauT0w72PCYHeo8VXvHU2uHtF2", "upTauKN0DOSBTcJFJRTaDLHlZrt1"],
  // Opsional: nama tampilan per UID, misalnya { "UID_AKUN": "Ayah", "UID_PASANGAN": "Bunda" }
  memberNames: { "MutauT0w72PCYHeo8VXvHU2uHtF2": "Abiil", "upTauKN0DOSBTcJFJRTaDLHlZrt1": "Numnum" }
};
