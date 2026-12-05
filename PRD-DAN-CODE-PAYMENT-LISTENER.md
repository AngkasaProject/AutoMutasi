# Dokumen implementasi lama

Dokumen rancangan awal listener kini digantikan oleh aplikasi yang ada di workspace ini. Source of truth untuk arsitektur, konfigurasi, endpoint, dan langkah menjalankan aplikasi adalah [README.md](README.md); server ada di `src/server.js`, dashboard di `public/`, dan aplikasi listener Android di `android/`.

Rancangan awal mengandalkan parser nominal notifikasi secara umum dan Prisma/Postgres. MVP yang sekarang menggunakan SQLite serta memasangkan mutasi hanya jika ada tepat satu order pending dengan nominal yang sama. Integrasi resmi acquirer tetap direkomendasikan sebagai konfirmasi settlement.
