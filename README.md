# AutoMutasi

**Detail app · Versi 1.5.0**

Dashboard self-hosted untuk mengelola payload QRIS, membuat QRIS dinamis dan transaksi, memantau status, mengelola webhook, dan menerbitkan API key untuk integrasi aplikasi. AutoMutasi membentuk payload EMV QRIS dan gambar QR, tetapi bukan pemroses/konfirmator settlement.

## Mulai cepat

Butuh Node.js 20+.

1. Install dependency: `npm install`.
2. Salin `.env.example` menjadi `.env`. Isi `BOOTSTRAP_ADMIN_USERNAME`, `BOOTSTRAP_ADMIN_PASSWORD` (minimal 8 karakter), dan `DATA_ENCRYPTION_KEY`. Buat kunci dengan `node -p "require('node:crypto').randomBytes(32).toString('hex')"`.
3. Jalankan `npm start`, lalu buka `http://localhost:3000/#/login`.
4. Login; ubah password awal jika diminta.
5. Pilih Sandbox. Buat profil QRIS atau rekening, lalu buat transaksi uji.

Database SQLite dibuat otomatis. Untuk VPS, isi `PUBLIC_BASE_URL` dan ikuti bagian Docker di bawah.

Dashboard frontend berada di `web/` dan dibangun menjadi aset statis di `public/` dengan `npm run build:web`. Jalankan build setelah mengubah frontend sebelum menjalankan `npm start` atau deploy ke Workers.

Bootstrap admin dibuat saat database belum memiliki admin. Mengubah nilai bootstrap di `.env` setelahnya tidak mengganti akun yang tersimpan di SQLite. Database dibuat otomatis sesuai `DATABASE_FILE`.

### Docker di VPS

Image membangun aset dashboard saat build dan menjalankan proses sebagai user non-root. SQLite disimpan di named volume `gateway-data`. Compose memublikasikan port container `3000` sebagai port host `3005`.

1. Pastikan Docker Compose aktif di VPS.
2. Salin `.env.example` menjadi `.env`, lalu isi kredensial bootstrap dan `DATA_ENCRYPTION_KEY`. Untuk hosted checkout, isi `PUBLIC_BASE_URL` dengan origin HTTPS publik gateway.
3. Jalankan `docker compose up -d --build`.
4. Untuk akses publik, arahkan reverse proxy HTTPS Anda ke `http://127.0.0.1:3005` dan batasi port host `3005` di firewall agar klien mengakses gateway melalui HTTPS. Gunakan origin HTTPS gateway yang sama pada `PUBLIC_BASE_URL`.

Listener Android native di `android/` adalah satu-satunya jalur penerimaan mutasi. Buat Listener API Key dari dashboard (Developer → API Key, pilih environment yang sama), lalu isi URL HTTPS server dan key tersebut di aplikasi. Endpoint mutasi: `POST /api/listener/{environment}/mutations`; cek koneksi: `GET /api/listener/{environment}/health`. Key dikirim sebagai `Authorization: Bearer <listener-key>`.


Perintah operasional:

```sh
docker compose logs -f qris-gateway
docker compose down
```

`docker compose down` mempertahankan volume database. Jangan gunakan `docker compose down -v` jika data staging perlu dipertahankan.

### Cloudflare Workers dengan D1 dan R2

Mode Workers menggunakan entrypoint Hono yang sama dengan VPS, D1 untuk database, R2 untuk gambar, dan binding Static Assets untuk landing page, dashboard, serta API Docs. SQLite pada VPS dan D1 adalah deployment terpisah: data tidak direplikasi dan tidak ada failover otomatis di antara keduanya.

Persiapan sekali untuk akun Cloudflare:

1. Buat database dan bucket:

   ```sh
   npx wrangler d1 create qris-gateway
   npx wrangler r2 bucket create qris-gateway-assets
   ```

2. Salin `database_id` dari output D1 ke `wrangler.toml`. Pastikan nama bucket pada config sama dengan bucket R2 yang dibuat.
3. Isi `PUBLIC_BASE_URL` sebagai Worker variable/secret dengan origin HTTPS Worker yang akan dipakai untuk hosted checkout. Jangan tambahkan path atau trailing route.
4. Simpan `BOOTSTRAP_ADMIN_USERNAME`, `BOOTSTRAP_ADMIN_PASSWORD`, dan `DATA_ENCRYPTION_KEY` sebagai Worker secrets:

   ```sh
   npx wrangler secret put BOOTSTRAP_ADMIN_USERNAME
   npx wrangler secret put BOOTSTRAP_ADMIN_PASSWORD
   npx wrangler secret put DATA_ENCRYPTION_KEY
   ```

   Pada database D1 kosong, Worker membuat akun admin pertama dari secrets tersebut saat menerima request. Mengubah secret setelah akun terbentuk tidak mengganti password di database.

Deploy dan migrasi:

```sh
npm run build:web
npx wrangler d1 migrations apply DB --remote
npm run deploy:worker
```

Jalankan `npx wrangler d1 migrations apply DB --remote` setiap kali ada migrasi baru, sebelum deploy versi yang membutuhkan skema tersebut. File migrasi awal ada di `migrations/`. Untuk mencoba secara lokal dengan D1/R2 simulasi dan assets lokal:

```sh
npm run migrate:d1:local
npm run dev:worker
```

`wrangler.toml` saat ini berisi placeholder `database_id`; deploy remote belum dapat dilakukan sebelum diganti dan resource Cloudflare dibuat. Mode lokal serta bundling Worker sudah diuji, tetapi deployment ke akun Cloudflare belum dilakukan. Persiapkan backup D1 terpisah; ketersediaan dan pemulihan mengikuti konfigurasi Cloudflare dan bukan jaminan uptime absolut.

#### Pindah data antara SQLite dan D1

SQLite dan D1 tidak direplikasi. Untuk memindahkan data, hentikan penulisan transaksi pada sumber selama ekspor/impor dan buat backup terpisah terlebih dahulu. Migrasi ini menyalin seluruh record aplikasi, termasuk hash kredensial, secret webhook, nomor rekening, dan riwayat pembayaran; simpan file SQL lokal dengan aman dan jangan commit atau membagikannya.

SQLite ke D1:

1. Jalankan versi VPS terbaru sekali agar seluruh migrasi SQLite diterapkan, lalu hentikan server.
2. Buat/migrasikan D1 seperti langkah di atas, kemudian ekspor database SQLite:

   ```sh
   npm run export:sqlite:d1 -- ./data/gateway.sqlite ./data/d1-import.sql
   ```

3. Jalankan impor hanya ke D1 baru/kosong:

   ```sh
   npx wrangler d1 execute DB --remote --file ./data/d1-import.sql --yes
   ```

4. Pindahkan gambar yang tercatat di database:

   ```sh
   npm run sync:assets:r2 -- upload ./data/gateway.sqlite ./data/uploads qris-gateway
   ```

D1 ke SQLite:

1. Ekspor data saja dari D1:

   ```sh
   npm run export:d1:sqlite -- --remote --output ./data/d1-export.sql
   ```

2. Impor ke file SQLite baru yang belum pernah ada. Script menyiapkan skema lokal terbaru sebelum mengimpor record:

   ```sh
   npm run import:d1:sqlite -- ./data/gateway-from-d1.sqlite ./data/d1-export.sql
   ```

3. Unduh aset dari R2 ke folder storage lokal baru:

   ```sh
   npm run sync:assets:r2 -- download ./data/gateway-from-d1.sqlite ./data/uploads-from-d1 qris-gateway
   ```

Periksa akun, profil QRIS, rekening, hosted checkout, dan aset sebelum mengalihkan trafik. Hindari menulis bersamaan ke sumber dan target; kedua deployment tidak menjalankan replikasi atau sinkronisasi otomatis.

## Dashboard

- Halaman publik berada di `/#/` dengan tautan dokumentasi di `/#/docs`; dashboard admin berada di `/#/login` dan setelah login menggunakan `/#/dashboard`. Dokumentasi API tidak memerlukan login.
- Navigasi sidebar berkelompok menjadi QRIS (Ringkasan, QRIS merchant, Rekening, Transaksi, Mutasi masuk) dan Developer (Webhook, API Key, API Docs). Halaman Webhook memiliki tab Outbound Webhook dan Delivery History. Hanya konten halaman aktif yang ditampilkan; tautan lama `#integrations` tetap diarahkan ke Webhook.
- Ringkasan total, pending, dan pembayaran berhasil; transaksi dan mutasi terbaru diperbarui berkala.
- Menu Rekening berada tepat di bawah QRIS merchant. Menu Transaksi dapat membuat order QRIS atau instruksi transfer ke rekening aktif. Transaksi rekening menyimpan snapshot nama, bank, dan nomor rekening lengkap agar detail penerima dan nominal tetap dapat dilihat ulang di panel detail.
- Mode pembayaran langsung tetap menjadi default. Jika hosted checkout dipilih, Dashboard atau REST API mengembalikan URL unik untuk order tersebut; daftar transaksi menyediakan aksi rotasi yang mencabut URL lama.
- Atur origin aplikasi yang diizinkan per environment pada menu API Key sebelum menggunakan hosted checkout. Redirect setelah pembayaran hanya menerima `return_url` yang origin-nya cocok dengan allowlist.
- Atur nama merchant, logo, dan warna aksen hosted checkout pada menu API Key. Pengaturan berlaku per environment; nominal, status, masa berlaku, QRIS, dan instruksi rekening tetap berasal dari order dan tidak dapat diubah lewat branding.
- Kelola profil QRIS dengan mengunggah gambar PNG, JPG, atau WebP (maksimum 8 MB). Bundle lokal `jsQR` membaca kode dan memeriksa payload/CRC di browser; payload disimpan untuk proses server, tetapi tidak ditampilkan. Setiap profil memiliki ID QR acak empat digit. Hanya satu profil yang aktif per environment; mengaktifkan profil lain otomatis menonaktifkan yang sebelumnya. Profil yang masih dipakai order pending tidak dapat dihapus.
- Pilih profil QRIS berdasarkan nama/ID dan buat order. Hasil QR dinamis tampil berdampingan dengan form, termasuk nama, ID tanpa awalan `#`, nominal, status, dan waktu kedaluwarsa. QR dapat diunduh sebagai PNG atau disalin sebagai gambar; payload tidak ditampilkan atau disalin sebagai teks.
- Untuk QRIS dan transfer rekening, nominal yang dimasukkan adalah nominal dasar. Sistem menambahkan kode unik acak 1–999; dashboard dan REST API juga mendukung kode custom saat metode pembayaran dipatok. Nominal akhir dijaga unik di antara seluruh order pending pada environment yang sama, bukan hanya order dengan nominal dasar yang sama. Reservasi dilepas ketika order lunas atau kedaluwarsa, sehingga kode dapat dipakai ulang; riwayat order tetap disimpan. Transfer PaymentLink mendapat kode unik; QRIS PaymentLink mempertahankan nominal tetap tanpa kode.
- Kelola endpoint webhook HTTPS serta lihat status pengiriman. Hanya invoice yang dibuat melalui REST API (`source: "api"`) mengirim webhook setelah status `PAID`. Invoice dashboard dan PaymentLink tidak mengirim webhook. `REJECTED_REDIRECT` berarti URL penerima mengalihkan request; ganti dengan URL final.
- Buat/cabut API key integrasi dan salin URL REST/listener yang sesuai dengan server serta environment aktif. Nilai key penuh hanya ditampilkan sekali setelah pembuatan.
- Buat/cabut Listener API Key Android secara terpisah dari API key REST. Key terikat pada environment, hash key disimpan server, dan nilai penuh hanya ditampilkan sekali setelah dibuat.
- Pilih lingkungan Sandbox atau Production. Profil QRIS, order, mutasi, webhook, API key, dan riwayat konfirmasi dipisahkan per lingkungan; halaman Production menampilkan peringatan aktif.
- Klik status transaksi yang masih menunggu untuk membuka dialog konfirmasi lunas manual setelah memastikan pembayaran sudah diterima. Tindakan ini tercatat dalam audit dan mengirim event webhook dengan `verification_method: "admin_manual"`. Aksi detail pada transaksi terbaru memuat ulang detail QRIS atau rekening di panel samping.
- Setiap order menampilkan sumber aplikasi pembayaran yang dikirim listener (misalnya label aplikasi wallet) atau konfirmasi admin manual. Listener memakai pencocokan heuristik dan bukan settlement terverifikasi acquirer.
- Login admin memakai password scrypt, cookie HTTP-only SameSite Strict, sesi pada SQLite atau D1, dan pembatasan percobaan login. Cookie Secure aktif pada Workers dan saat `NODE_ENV=production` di VPS.

### Sandbox dan Production

Dashboard memakai Sandbox secara default. Pilihan lingkungan disimpan di browser. Data lama pada database akan tetap tersedia dan dianggap sebagai data Sandbox; profil QRIS lama mendapat ID empat digit saat migrasi. Production dimulai tanpa profil QRIS, webhook, order, atau API key. `STATIC_QRIS`, bila diatur, hanya membuat profil awal di Sandbox. ID QR unik di dalam tiap environment dan hanya satu profil QRIS dapat aktif per environment.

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

`payment_method` default adalah `qris`. Sertakan `qris_id` empat digit dari profil QRIS environment tersebut. Nominal dasar dapat berupa integer positif atau string digit murni (`"50000"`); format ambigu seperti `"50.000"` ditolak dengan HTTP 400. Kode unik acak 1–999 ditambahkan secara default untuk QRIS maupun transfer rekening. Kirim `unique_code` integer 1–999 bila ingin memilihnya sendiri; nominal akhir yang masih digunakan order pending tidak dapat dipakai ulang.

Gateway membuat QRIS dinamis dan merender gambar PNG di server. Respons create berisi `qr_data_url` (`data:image/png;base64,...`), jadi aplikasi cukup menampilkan gambar tersebut dan tidak perlu mengubah payload QR menjadi gambar. Simpan `qr_data_url` dari respons create; endpoint polling status tidak mengirim gambar base64.

### Buat order transfer rekening

```http
POST /api/v1/orders
Content-Type: application/json
X-API-Key: qpk_sandbox_...

{"invoice_id":"INV-1002","amount":75000,"payment_method":"account","account_id":"ACCOUNT_ID"}
```

`account_id` harus berasal dari daftar rekening aktif pada environment yang sama. Respons create/status menyertakan snapshot nama, bank, dan nomor rekening lengkap untuk ditampilkan sebagai instruksi transfer. Order rekening menambahkan kode unik 1–999 ke nominal dasar dan menyertakan `amount` final, `base_amount`, serta `unique_code`; tidak ada gambar QRIS.

### Hosted payment page opsional

Secara default aplikasi Anda tetap menampilkan QRIS atau instruksi rekening langsung dari respons order seperti di atas. Untuk checkout hosted ala payment page, daftarkan origin aplikasi pada menu Developer → API Key, lalu kirim `checkout_mode: "hosted"` dan `return_url` yang origin-nya sudah diizinkan. Server harus memiliki `PUBLIC_BASE_URL` yang menunjuk ke origin gateway HTTPS di Production.

Halaman hosted memakai template responsif yang dapat diberi nama merchant, logo PNG/JPG/WebP (maksimum 1 MB), dan warna aksen. Branding diatur per environment pada menu API Key. Nominal, status, masa berlaku, QRIS, dan instruksi rekening tetap berasal dari data order dan tidak dapat diubah lewat branding; HTML/CSS bebas tidak didukung.

Tanpa `checkout_mode: "hosted"`, `payment_method` yang tidak dikirim tetap berarti QRIS seperti sebelumnya. Untuk Hosted Payment, `payment_method` boleh tidak dikirim agar pelanggan memilih QRIS atau transfer setelah membuka halaman hosted. Jika metode dikirim, pilihan itu tetap dipatok agar integrasi hosted yang sudah ada tidak berubah. `account_id` dapat dipakai untuk mematok rekening transfer; jika tidak dikirim, pelanggan memilih rekening aktif yang tersedia.

Respons hosted menyertakan `checkout_url`. Simpan URL ini pada record order di backend aplikasi Anda. Jika pelanggan menutup tab, buka URL yang sama selama tagihan belum kedaluwarsa—jangan membuat order baru hanya karena halaman ditutup. Setelah status terkonfirmasi PAID, halaman API-hosted mengarahkan kembali ke `return_url` dengan query `payment_status=PAID` dan `invoice_id`. Aplikasi tetap harus mengonfirmasi status dari API atau webhook, bukan mempercayai redirect browser.

Jika URL hilang atau terkompromi, rotasi link dengan endpoint `POST /api/v1/orders/{invoice_id}/checkout-link`; token lama langsung dicabut. Rotasi hanya tersedia untuk order hosted yang pending dan belum kedaluwarsa. Link kedaluwarsa tidak dapat dipakai untuk membayar; buat order baru jika pelanggan ingin mencoba kembali. Token link adalah bearer secret dan tidak dapat menggantikan API Key.

### PaymentLink dashboard

Menu **PaymentLink** digunakan untuk menagih pelanggan melalui tautan yang dibuat dari dashboard. Masukkan nominal dasar dan, bila perlu, deskripsi; sistem membuat invoice ID secara otomatis. Pelanggan membuka link yang sama, memilih QRIS atau salah satu rekening aktif, lalu menyelesaikan satu tagihan. QRIS PaymentLink tetap memakai nominal tetap tanpa kode unik; transfer rekening menambahkan kode unik 1–999. Link berlaku mengikuti `ORDER_TTL_MINUTES`; status dapat dipantau di menu PaymentLink. Jika URL hilang, terbitkan URL baru untuk mencabut token sebelumnya. Pembatalan menutup tagihan pending.

PaymentLink terpisah dari **Branding checkout**: halaman branding hanya mengatur nama, logo, dan warna checkout.

### Polling dan error

Ambil status dengan `GET /api/v1/orders/{invoice_id}` menggunakan key yang sama. Hosted session yang belum dipilih tetap berstatus `PENDING`; setelah pelanggan memilih metode, endpoint mengembalikan order dan status pembayarannya. Respons memuat status (`PENDING`, `PAID`, atau `EXPIRED`), waktu kedaluwarsa/pelunasan, sumber pembayaran, dan snapshot rekening untuk order transfer. Status berubah menjadi `EXPIRED` saat order kedaluwarsa; order tersebut tidak dapat dikonfirmasi lunas melalui listener maupun admin. `invoice_id` unik pada setiap environment.

Error REST berbentuk JSON `{ "error": "..." }`. HTTP 400 berarti input, metode checkout, atau `return_url` tidak valid/tidak diizinkan; 401 API Key tidak valid, 404 resource tidak ditemukan/aktif, 409 invoice/nominal bentrok atau link tidak dapat dirotasi, 413 body terlalu besar, 422 konfigurasi QRIS/rekening tidak valid, 503 QRIS atau konfigurasi `PUBLIC_BASE_URL` belum tersedia, dan 500 kegagalan server. Gunakan pesan `error` untuk diagnosis dan jangan menganggap timeout sebagai pembayaran berhasil.

## Webhook

### Atur webhook

1. Pilih environment di dashboard.
2. Buka **Developer → Webhook**. Masukkan URL HTTPS publik penerima dan secret minimal 16 karakter.
3. URL harus langsung menerima request. Jika **Delivery History** menunjukkan `REJECTED_REDIRECT`, URL mengalihkan request; ganti dengan URL final. AutoMutasi tidak mengikuti redirect.
4. Verifikasi HMAC-SHA256 di `x-signature` dari raw request body. Simpan `x-event-id` agar event yang sama tidak diproses dua kali.

`payment.succeeded` hanya dikirim untuk invoice yang dibuat melalui REST API (`source: "api"`) setelah statusnya `PAID`. Listener Android atau konfirmasi manual admin dapat melunasi invoice API, dan keduanya memicu webhook. Invoice yang dibuat dari dashboard atau PaymentLink tidak memicu webhook. Membuat invoice lewat API saja belum mengirim webhook karena invoice masih `PENDING`.

Webhook dikirim satu kali; tidak ada retry otomatis. Cek status pembayaran melalui polling REST.

## Android listener dan pencocokan

Source listener Android ada di `android/`. Buka folder tersebut di Android Studio dengan JDK 17 dan Android SDK 35, atau jalankan `.\gradlew.bat :app:assembleDebug` dari folder `android\` di Windows. Hubungkan aplikasi dengan Listener API Key dan URL server dari menu Developer → API Key.

Langkah menghubungkan perangkat:

1. Buka Developer → API Key, pilih environment, masukkan nama perangkat, lalu buat QR pairing.
2. QR berlaku 5 menit dan hanya bisa digunakan sekali. Pasang APK, buka Pengaturan → "Pair dari dashboard dengan QR", lalu pindai QR yang tampil pada dashboard. URL server, environment, dan listener key akan dikonfigurasi otomatis; key tersimpan terenkripsi di perangkat dan muncul pada daftar Listener API Key dashboard.
3. Isi allowlist package aplikasi bank/e-wallet (dipisah koma), lalu buka akses notifikasi Android. Tekan "Uji koneksi" bila ingin memeriksa koneksi ke `/api/listener/{environment}/health`.
4. Pastikan aplikasi tidak dihentikan paksa oleh penghemat baterai; WorkManager mengantrekan pengiriman ulang setelah gangguan jaringan. Key yang dicabut atau salah akan berhenti dicoba, sedangkan respons 5xx/429/408 tetap dicoba ulang.
5. Untuk pencatatan mutasi per rekening, buka Pengaturan → Rekening Mutasi → "Muat daftar rekening" dan pilih rekening aktif yang sesuai. Endpoint daftar memakai bearer listener key dan hanya mengembalikan rekening aktif di environment itu. Jika tetap memilih rekening aktif default, server memilih rekening aktif pertama.

Pemindai QR menggunakan Google Play services. Jika perangkat tidak mendukung pemindai tersebut, buat Listener API Key manual dari dashboard dan masukkan URL server serta key di Pengaturan Android. API key REST dibuat dan dicabut dari card API Key pada halaman yang sama; nilainya ditampilkan satu kali setelah dibuat.

Key Sandbox dan Production disimpan terpisah secara terenkripsi di perangkat. URL mutasi dibentuk sebagai `/api/listener/sandbox/mutations` atau `/api/listener/production/mutations`. Tahap pembacaan dan pengiriman dilaporkan ke `/api/listener/{environment}/events` dan tampil pada Dashboard → Mutasi masuk; server menyimpan label tahap, waktu, sumber, referensi, nominal bila sudah terurai, dan ID perangkat acak—bukan isi teks notifikasi atau kredensial. Log dibatasi 20.000 event terbaru per environment dan dipangkas bertahap; pelaporan diagnostik bersifat best-effort sehingga perlu koneksi aktif dan key valid. Isi teks notifikasi tidak disimpan; aplikasi hanya mengirim referensi, nominal, label sumber, dan waktu setelah teks lolos filter pembayaran masuk berhasil. Filter notifikasi bersifat heuristik; uji setiap aplikasi sumber pada Sandbox sebelum mengaktifkan Production. `LISTENER_API_KEY_SANDBOX` dan `LISTENER_API_KEY_PRODUCTION` tetap tersedia sebagai fallback server opsional; `LISTENER_API_KEY` lama juga diterima sebagai fallback Sandbox.

Daftar rekening aktif dapat diambil listener dari `GET /api/listener/{environment}/accounts` dengan header `Authorization: Bearer <listener-key>`. Setiap objek memuat `id`, `name`, `bank`, dan `account_number_masked`. Saat mengirim mutasi, Android menyertakan `account_id` pilihan; bila tidak ada, server mengaitkan mutasi ke rekening aktif pertama atau menyimpan `account_id` kosong jika belum ada rekening aktif.

Listener Android yang sudah diuji untuk QRIS menggunakan pembacaan notifikasi yang sama untuk menerima mutasi transfer rekening; tidak diperlukan parser notifikasi baru. Backend otomatis menandai order PAID pada Sandbox maupun Production hanya jika tepat satu order pending cocok dengan nominal; untuk transaksi rekening, rekening tujuan juga harus cocok dengan `account_id` mutasi. Nominal yang ambigu atau tidak cocok tetap pending agar admin dapat meninjau dan mengonfirmasi manual. Ini adalah perilaku heuristik yang dapat salah atau dipalsukan, termasuk di Production, dan bukan settlement resmi. Untuk konfirmasi pembayaran berjaminan, hubungkan API/webhook resmi acquirer. Pembuatan payload QRIS hanya membentuk QR pembayaran dengan nominal, bukan memproses settlement.

Tombol simulasi pembayaran sintetis tersedia di aplikasi Android hanya saat Sandbox dipilih. Gunakan nominal akhir yang tercantum pada order Sandbox; simulasi tidak dapat dipakai saat Production aktif.

## Konfigurasi `.env`

- `PORT`: port server (default 3000).
- `PUBLIC_BASE_URL`: origin publik gateway untuk membuat URL hosted checkout, misalnya `https://gateway.example`. Wajib HTTPS di Production; tidak diperlukan untuk mode direct.
- `DATABASE_FILE`: lokasi SQLite.
- `UPLOADS_DIR`: direktori persisten untuk gambar QRIS merchant dan logo hosted checkout (default `./data/uploads`).
- `BOOTSTRAP_ADMIN_USERNAME`, `BOOTSTRAP_ADMIN_PASSWORD`: akun awal saat database kosong.
- `ADMIN_SESSION_TTL_HOURS`: masa berlaku sesi (1–168 jam).
- `LISTENER_API_KEY_SANDBOX`: optional bearer key untuk endpoint Android listener native Sandbox.
- `LISTENER_API_KEY_PRODUCTION`: optional bearer key untuk endpoint Android listener native Production.
- `LISTENER_API_KEY`: alias legacy opsional untuk fallback key Sandbox.
- `STATIC_QRIS`: payload QRIS statis opsional untuk membuat profil awal Sandbox.
- `ORDER_TTL_MINUTES`: masa berlaku transaksi (maksimum 24 jam).
- `DATA_ENCRYPTION_KEY`: kunci 32-byte dalam 64 karakter hex untuk mengenkripsi nomor rekening dan secret webhook di database. Buat dengan `node -p "require('node:crypto').randomBytes(32).toString('hex')"` dan simpan backup kunci secara terpisah. Data lama dienkripsi otomatis saat aplikasi mulai; kehilangan atau mengganti kunci tanpa re-enkripsi membuat data tersebut tidak dapat dibaca.

