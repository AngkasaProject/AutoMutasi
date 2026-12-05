# QRIS Gateway

Dashboard self-hosted yang mengambil alur QRISly sebagai referensi: kelola payload QRIS, buat QRIS dinamis dan transaksi, pantau status, kelola webhook, dan terbitkan API key untuk integrasi aplikasi. Referensi QRISly sendiri mendokumentasikan pembuatan QRIS dinamis, tracking transaksi, webhook, pengelolaan QRIS, API key, serta endpoint REST. Aplikasi membentuk payload EMV QRIS dan gambar QR, tetapi bukan pemroses/konfirmator settlement.

## Jalankan

1. Gunakan Node.js 20+ dan `npm install`.
2. Salin `.env.example` sebagai `.env`, lalu set `BOOTSTRAP_ADMIN_USERNAME` dan `BOOTSTRAP_ADMIN_PASSWORD` (minimal 8 karakter). Listener API Key per environment dapat dibuat dari dashboard; variabel `LISTENER_API_KEY_SANDBOX` dan `LISTENER_API_KEY_PRODUCTION` hanya fallback opsional. Isi `STATIC_QRIS` bila ingin membuat profil QRIS Sandbox pertama otomatis.
3. Jalankan `npm start`, buka `http://localhost:3000`, dan login memakai kredensial bootstrap.

Styling dashboard memakai Tailwind CSS. Source style dan JavaScript dashboard ada di `src/styles.css` dan `src/dashboard.js`; `npm start` membangun `public/style.css` dan bundle `public/app.js` secara lokal sebelum server berjalan (tanpa CDN runtime).

Bootstrap admin dibuat saat database belum memiliki admin. Mengubah nilai bootstrap di `.env` setelahnya tidak mengganti akun yang tersimpan di SQLite. Database dibuat otomatis sesuai `DATABASE_FILE`.

### Docker di VPS dengan Cloudflare Tunnel

Image membangun aset dashboard saat build dan menjalankan proses sebagai user non-root. SQLite disimpan di named volume `gateway-data`. Aplikasi tidak memublikasikan port ke host; `cloudflared` menghubungkan container ke Cloudflare melalui tunnel keluar. Token tunnel hanya diberikan ke container `cloudflared`, bukan ke aplikasi.

1. Pastikan Docker Compose aktif di VPS.
2. Buat Cloudflare Tunnel di dashboard Cloudflare dan salin token tunnel.
3. Salin `.env.example` menjadi `.env`, lalu set `BOOTSTRAP_ADMIN_USERNAME`, `BOOTSTRAP_ADMIN_PASSWORD` yang unik, dan `CLOUDFLARE_TUNNEL_TOKEN`.
4. Jalankan `docker compose up -d --build`.
5. Di pengaturan tunnel Cloudflare, tambahkan Public Hostname untuk domain Anda dengan service `http://qris-gateway:3000`. Container tunnel dan aplikasi sudah berada di jaringan Compose yang sama.
6. Jangan membuka port aplikasi `3000` langsung ke internet. Jika menerapkan Cloudflare Access, pastikan aturan akses tetap mengizinkan klien API dan listener Android yang perlu menjangkau endpoint aplikasi.

Listener Android native di `android/` adalah satu-satunya jalur penerimaan mutasi. Buat Listener API Key dari dashboard (Developer → API Key, pilih environment yang sama), lalu isi URL HTTPS server dan key tersebut di aplikasi. Endpoint mutasi: `POST /api/listener/{environment}/mutations`; cek koneksi: `GET /api/listener/{environment}/health`. Key dikirim sebagai `Authorization: Bearer <listener-key>`.


Perintah operasional:

```sh
docker compose logs -f qris-gateway
docker compose down
```

`docker compose down` mempertahankan volume database. Jangan gunakan `docker compose down -v` jika data staging perlu dipertahankan.

## Dashboard

- Navigasi sidebar berkelompok menjadi QRIS (Ringkasan, QRIS merchant, Rekening, Transaksi, Mutasi masuk) dan Developer (Webhook, API Key, API Docs). Halaman Webhook memiliki tab Outbound Webhook dan Delivery History. Hanya konten halaman aktif yang ditampilkan; tautan lama `#integrations` tetap diarahkan ke Webhook.
- Ringkasan total, pending, dan pembayaran berhasil; transaksi dan mutasi terbaru diperbarui berkala.
- Menu Rekening berada tepat di bawah QRIS merchant. Menu Transaksi dapat membuat order QRIS atau instruksi transfer ke rekening aktif. Transaksi rekening menyimpan snapshot nama, bank, dan nomor rekening lengkap agar detail penerima dan nominal tetap dapat dilihat ulang di panel detail.
- Kelola profil QRIS dengan mengunggah gambar PNG, JPG, atau WebP (maksimum 8 MB). Bundle lokal `jsQR` membaca kode dan memeriksa payload/CRC di browser; payload disimpan untuk proses server, tetapi tidak ditampilkan. Setiap profil memiliki ID QR acak empat digit. Hanya satu profil yang aktif per environment; mengaktifkan profil lain otomatis menonaktifkan yang sebelumnya. Profil yang masih dipakai order pending tidak dapat dihapus.
- Pilih profil QRIS berdasarkan nama/ID dan buat order. Hasil QR dinamis tampil berdampingan dengan form, termasuk nama, ID tanpa awalan `#`, nominal, status, dan waktu kedaluwarsa. QR dapat diunduh sebagai PNG atau disalin sebagai gambar; payload tidak ditampilkan atau disalin sebagai teks.
- Untuk QRIS, nominal yang dimasukkan adalah nominal dasar. Sistem menambahkan kode unik acak 1–999; dashboard dan REST API juga mendukung kode custom. Nominal akhir dijaga unik di antara seluruh order pending pada environment yang sama, bukan hanya order dengan nominal dasar yang sama. Reservasi dilepas ketika order lunas atau kedaluwarsa, sehingga kode dapat dipakai ulang; riwayat order tetap disimpan. Transaksi rekening menggunakan nominal persis yang dimasukkan tanpa QR atau kode unik.
- Kelola endpoint webhook HTTPS serta lihat status pengiriman.
- Buat/cabut API key integrasi dan salin URL REST/listener yang sesuai dengan server serta environment aktif. Nilai key penuh hanya ditampilkan sekali setelah pembuatan.
- Buat/cabut Listener API Key Android secara terpisah dari API key REST. Key terikat pada environment, hash key disimpan server, dan nilai penuh hanya ditampilkan sekali setelah dibuat.
- Pilih lingkungan Sandbox atau Production. Profil QRIS, order, mutasi, webhook, API key, dan riwayat konfirmasi dipisahkan per lingkungan; halaman Production menampilkan peringatan aktif.
- Klik status transaksi yang masih menunggu untuk membuka dialog konfirmasi lunas manual setelah memastikan pembayaran sudah diterima. Tindakan ini tercatat dalam audit dan mengirim event webhook dengan `verification_method: "admin_manual"`. Aksi detail pada transaksi terbaru memuat ulang detail QRIS atau rekening di panel samping.
- Setiap order menampilkan sumber aplikasi pembayaran yang dikirim listener (misalnya label aplikasi wallet) atau konfirmasi admin manual. Listener memakai pencocokan heuristik dan bukan settlement terverifikasi acquirer.
- Login admin memakai password scrypt, cookie HTTP-only SameSite Strict, sesi SQLite, dan pembatasan percobaan login. Aktifkan `NODE_ENV=production` di balik HTTPS agar cookie Secure.

### Sandbox dan Production

Dashboard memakai Sandbox secara default. Pilihan lingkungan disimpan di browser. Data lama pada database akan tetap tersedia dan dianggap sebagai data Sandbox; profil QRIS lama mendapat ID empat digit saat migrasi. Production dimulai tanpa profil QRIS, webhook, order, atau API key. `STATIC_QRIS`, bila diatur, hanya membuat profil awal di Sandbox. ID QR unik di dalam tiap environment. Beberapa profil dapat diaktifkan bersamaan agar integrasi memilih QRIS tertentu berdasarkan `qris_id`.

Buat profil QRIS dan webhook terpisah di Production sebelum mengeluarkan API key atau menerima pembayaran. API key yang dibuat dari dashboard terikat pada lingkungannya; integrasi tidak dapat berpindah lingkungan dengan header. API key Sandbox memakai awalan `qpk_sandbox_`, sedangkan Production memakai `qpk_live_`.

## API integrasi

REST API menggunakan header `X-API-Key`. Key terikat pada environment saat dibuat, dan URL lengkap untuk server saat ini tampil pada halaman Developer → API Key. Simpan key hanya di backend aplikasi Anda; jangan masukkan ke browser atau aplikasi pengguna. Untuk daftar endpoint, contoh request/response, webhook, listener, dan katalog error, buka API Docs di dashboard.

### Daftar rekening aktif

Untuk menampilkan pilihan transfer, ambil rekening aktif pada environment key:

```http
GET /api/v1/accounts
X-API-Key: qpk_sandbox_...
```

Respons berisi `id`, `name`, `bank`, dan `account_number_masked`. Nomor lengkap tidak disertakan pada daftar ini.

### Buat order QRIS

```http
POST /api/v1/orders
Content-Type: application/json
X-API-Key: qpk_sandbox_...

{"invoice_id":"INV-1001","amount":50000,"qris_id":"4821"}
```

`payment_method` default adalah `qris`. Sertakan `qris_id` empat digit dari profil QRIS environment tersebut. Nominal dasar dapat berupa integer positif atau string digit murni (`"50000"`); format ambigu seperti `"50.000"` ditolak dengan HTTP 400. Kode unik acak 1–999 ditambahkan secara default. Kirim `unique_code` integer 1–999 bila ingin memilihnya sendiri; nominal akhir yang masih digunakan order pending tidak dapat dipakai ulang.

Gateway membuat QRIS dinamis dan merender gambar PNG di server. Respons create berisi `qr_data_url` (`data:image/png;base64,...`), jadi aplikasi cukup menampilkan gambar tersebut dan tidak perlu mengubah payload QR menjadi gambar. Simpan `qr_data_url` dari respons create; endpoint polling status tidak mengirim gambar base64.

### Buat order transfer rekening

```http
POST /api/v1/orders
Content-Type: application/json
X-API-Key: qpk_sandbox_...

{"invoice_id":"INV-1002","amount":75000,"payment_method":"account","account_id":"ACCOUNT_ID"}
```

`account_id` harus berasal dari daftar rekening aktif pada environment yang sama. Respons create/status menyertakan snapshot nama, bank, dan nomor rekening lengkap untuk ditampilkan sebagai instruksi transfer. Order transfer memakai nominal persis yang diminta, tanpa QRIS dan tanpa kode unik.

### Polling dan error

Ambil status dengan `GET /api/v1/orders/{invoice_id}` menggunakan key yang sama. Respons memuat status (`PENDING` atau `PAID`), waktu kedaluwarsa/pelunasan, sumber pembayaran, dan snapshot rekening untuk order transfer. `invoice_id` unik pada setiap environment.

Error REST berbentuk JSON `{ "error": "..." }`. HTTP 400 berarti input tidak valid, 401 API Key tidak valid, 404 resource tidak ditemukan/aktif, 409 invoice atau nominal unik bentrok, 413 body terlalu besar, 422 konfigurasi QRIS/rekening tidak valid, 503 QRIS belum tersedia pada environment, dan 500 kegagalan server. Gunakan pesan `error` untuk diagnosis dan jangan menganggap timeout sebagai pembayaran berhasil.

## Webhook

Daftarkan URL HTTPS dan secret minimal 16 karakter pada lingkungan yang sesuai. Saat order dikonfirmasi lunas, endpoint menerima JSON event `payment.succeeded`, header `x-event-id` dan `x-signature`. Body event memuat `environment`, `payment_method`, detail QRIS atau rekening tujuan, `payment_source`, dan `verification_method` (`android_listener` atau `admin_manual`). Signature adalah HMAC-SHA256 dari body JSON. Gunakan event ID untuk deduplikasi. Versi ini mencatat hasil sekali kirim; retry queue belum diterapkan.

## Android listener dan pencocokan

Listener Android merupakan client terpisah dari source gateway ini. Hubungkan client dengan Listener API Key dan URL server dari menu Developer → API Key.

Langkah menghubungkan perangkat:

1. Buka Developer → API Key, pilih environment, masukkan nama perangkat, lalu buat QR pairing.
2. QR berlaku 5 menit dan hanya bisa digunakan sekali. Pasang APK, buka Pengaturan → "Pair dari dashboard dengan QR", lalu pindai QR yang tampil pada dashboard. URL server, environment, dan listener key akan dikonfigurasi otomatis; key tersimpan terenkripsi di perangkat dan muncul pada daftar Listener API Key dashboard.
3. Isi allowlist package aplikasi bank/e-wallet (dipisah koma), lalu buka akses notifikasi Android. Tekan "Uji koneksi" bila ingin memeriksa koneksi ke `/api/listener/{environment}/health`.
4. Pastikan aplikasi tidak dihentikan paksa oleh penghemat baterai; WorkManager mengantrekan pengiriman ulang setelah gangguan jaringan. Key yang dicabut atau salah akan berhenti dicoba, sedangkan respons 5xx/429/408 tetap dicoba ulang.
5. Untuk pencatatan mutasi per rekening, buka Pengaturan → Rekening Mutasi → "Muat daftar rekening" dan pilih rekening aktif yang sesuai. Endpoint daftar memakai bearer listener key dan hanya mengembalikan rekening aktif di environment itu. Jika tetap memilih rekening aktif default, server memilih rekening aktif pertama.

Pemindai QR menggunakan Google Play services. Jika perangkat tidak mendukung pemindai tersebut, buat Listener API Key manual dari dashboard dan masukkan URL server serta key di Pengaturan Android. API key REST dibuat dan dicabut dari card API Key pada halaman yang sama; nilainya ditampilkan satu kali setelah dibuat.

Key Sandbox dan Production disimpan terpisah secara terenkripsi di perangkat. URL mutasi dibentuk sebagai `/api/listener/sandbox/mutations` atau `/api/listener/production/mutations`. Isi teks notifikasi tidak disimpan; aplikasi hanya mengirim referensi, nominal, label sumber, dan waktu setelah teks lolos filter pembayaran masuk berhasil. Filter notifikasi bersifat heuristik; uji setiap aplikasi sumber pada Sandbox sebelum mengaktifkan Production. `LISTENER_API_KEY_SANDBOX` dan `LISTENER_API_KEY_PRODUCTION` tetap tersedia sebagai fallback server opsional; `LISTENER_API_KEY` lama juga diterima sebagai fallback Sandbox.

Daftar rekening aktif dapat diambil listener dari `GET /api/listener/{environment}/accounts` dengan header `Authorization: Bearer <listener-key>`. Setiap objek memuat `id`, `name`, `bank`, dan `account_number_masked`. Saat mengirim mutasi, Android menyertakan `account_id` pilihan; bila tidak ada, server mengaitkan mutasi ke rekening aktif pertama atau menyimpan `account_id` kosong jika belum ada rekening aktif.

Listener Android yang sudah diuji untuk QRIS menggunakan pembacaan notifikasi yang sama untuk menerima mutasi transfer rekening; tidak diperlukan parser notifikasi baru. Backend otomatis menandai order PAID pada Sandbox maupun Production hanya jika tepat satu order pending cocok dengan nominal; untuk transaksi rekening, rekening tujuan juga harus cocok dengan `account_id` mutasi. Nominal yang ambigu atau tidak cocok tetap pending agar admin dapat meninjau dan mengonfirmasi manual. Ini adalah perilaku heuristik yang dapat salah atau dipalsukan, termasuk di Production, dan bukan settlement resmi. Untuk konfirmasi pembayaran berjaminan, hubungkan API/webhook resmi acquirer. Pembuatan payload QRIS hanya membentuk QR pembayaran dengan nominal, bukan memproses settlement.

Tombol simulasi pembayaran sintetis tersedia di aplikasi Android hanya saat Sandbox dipilih. Gunakan nominal akhir yang tercantum pada order Sandbox; simulasi tidak dapat dipakai saat Production aktif.

## Konfigurasi `.env`

- `PORT`: port server (default 3000).
- `DATABASE_FILE`: lokasi SQLite.
- `BOOTSTRAP_ADMIN_USERNAME`, `BOOTSTRAP_ADMIN_PASSWORD`: akun awal saat database kosong.
- `ADMIN_SESSION_TTL_HOURS`: masa berlaku sesi (1–168 jam).
- `LISTENER_API_KEY_SANDBOX`: optional bearer key untuk endpoint Android listener native Sandbox.
- `LISTENER_API_KEY_PRODUCTION`: optional bearer key untuk endpoint Android listener native Production.
- `LISTENER_API_KEY`: alias legacy opsional untuk fallback key Sandbox.
- `STATIC_QRIS`: payload QRIS statis opsional untuk membuat profil awal Sandbox.
- `ORDER_TTL_MINUTES`: masa berlaku transaksi (maksimum 24 jam).
- `CLOUDFLARE_TUNNEL_TOKEN`: token Cloudflare Tunnel yang diperlukan untuk menjalankan service tunnel di Docker Compose.

