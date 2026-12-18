import { useState, type ReactNode } from 'react'
import { IconChevronDown } from '@tabler/icons-react'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { getEnvironment } from '@/lib/api'

const navigation = [
  {
    title: 'Getting Started',
    sections: [
      { id: 'introduction', label: 'Introduction' },
      { id: 'authentication', label: 'Authentication' },
      { id: 'flow', label: 'Flow Overview' },
      { id: 'setup', label: 'Setup' },
      { id: 'amounts', label: 'Amount and Unique Code' },
      { id: 'checkout-modes', label: 'Direct vs Hosted Checkout' }
    ]
  },
  {
    title: 'REST API',
    sections: [
      { id: 'endpoints', label: 'Available Endpoints' },
      { id: 'accounts', label: 'Available Accounts' },
      { id: 'create-order', label: 'Create Order' },
      { id: 'hosted-checkout', label: 'Hosted Payment Page' },
      { id: 'payment-link', label: 'PaymentLink' },
      { id: 'qris-image', label: 'QRIS Image' },
      { id: 'order-status', label: 'Order Status' }
    ]
  },
  {
    title: 'Notifications',
    sections: [
      { id: 'webhook', label: 'Webhook' },
      { id: 'listener', label: 'Mobile App Listener' }
    ]
  },
  {
    title: 'Reference',
    sections: [
      { id: 'errors', label: 'Error Handling' },
      { id: 'security', label: 'Security Notes' }
    ]
  }
]

const qrisRequest = `curl --request POST "$API_ENDPOINT/orders" \\
  --header "Content-Type: application/json" \\
  --header "X-API-Key: $QRIS_API_KEY" \\
  --data '{"invoice_id":"INV-2001","amount":50000,"qris_id":"4821"}'`

const accountRequest = `curl --request POST "$API_ENDPOINT/orders" \\
  --header "Content-Type: application/json" \\
  --header "X-API-Key: $QRIS_API_KEY" \\
  --data '{"invoice_id":"INV-2002","amount":75000,"payment_method":"account","account_id":"ACCOUNT_ID"}'`

const hostedRequest = `curl --request POST "$API_ENDPOINT/orders" \\
  --header "Content-Type: application/json" \\
  --header "X-API-Key: $QRIS_API_KEY" \\
  --data '{"invoice_id":"INV-2003","amount":75000,"payment_method":"account","account_id":"ACCOUNT_ID","checkout_mode":"hosted","return_url":"https://shop.example/checkout/complete"}'`

const hostedChoiceRequest = `curl --request POST "$API_ENDPOINT/orders" \\
  --header "Content-Type: application/json" \\
  --header "X-API-Key: $QRIS_API_KEY" \\
  --data '{"invoice_id":"INV-2004","amount":75000,"checkout_mode":"hosted","return_url":"https://shop.example/checkout/complete"}'`

const webhookVerification = `const { createHmac, timingSafeEqual } = require('node:crypto')

function isValidWebhook(rawBody, signature, secret) {
  const expected = createHmac('sha256', secret).update(rawBody).digest()
  const received = Buffer.from(signature || '', 'hex')
  return received.length === expected.length && timingSafeEqual(received, expected)
}`

function CodeBlock({ children }: { children: string }) {
  return (
    <pre className="bg-muted overflow-x-auto rounded-md p-3 text-xs leading-relaxed">
      <code>{children}</code>
    </pre>
  )
}

function DocSection({
  id,
  title,
  description,
  children
}: {
  id: string
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <section id={id} className="scroll-mt-20">
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">{title}</CardTitle>
          {description ? <CardDescription>{description}</CardDescription> : null}
        </CardHeader>
        <CardContent className="space-y-4 text-sm leading-6">{children}</CardContent>
      </Card>
    </section>
  )
}

const errors = [
  { id: 'invalid-order', status: '400', when: 'invoice_id atau amount hilang/tidak valid', action: 'Gunakan invoice_id 1-80 karakter yang valid dan amount integer positif.' },
  { id: 'invalid-method', status: '400', when: 'payment_method bukan qris atau account', action: 'Kirim qris/account; payment_method boleh tidak dikirim hanya untuk checkout_mode hosted.' },
  { id: 'invalid-qris-id', status: '400', when: 'qris_id tidak berisi empat digit', action: 'Kirim ID profil QRIS empat digit yang aktif pada environment key.' },
  { id: 'invalid-unique-code', status: '400', when: 'unique_code atau nominal dasar tidak valid', action: 'Gunakan unique_code integer 1-999 dan nominal yang aman untuk penambahan kode.' },
  { id: 'invalid-account', status: '400', when: 'account_id transfer tidak ada atau formatnya salah', action: 'Ambil ID dari GET /api/v1/accounts dan kirim pada order transfer.' },
  { id: 'invalid-return-url', status: '400', when: 'checkout_mode tidak valid atau origin return_url belum diizinkan', action: 'Gunakan embedded atau hosted dan daftarkan origin HTTPS di API Key untuk environment terkait.' },
  { id: 'checkout-link-conflict', status: '409', when: 'Link order bukan hosted, sudah lunas, atau sudah kedaluwarsa', action: 'Rotasi hanya tersedia untuk order hosted yang masih pending dan belum kedaluwarsa.' },
  { id: 'checkout-url-config', status: '503', when: 'PUBLIC_BASE_URL belum diatur untuk hosted checkout', action: 'Atur PUBLIC_BASE_URL ke origin gateway yang dapat diakses pelanggan; gunakan HTTPS di production.' },
  { id: 'invalid-json', status: '400', when: 'Body bukan JSON valid', action: 'Kirim JSON valid dengan Content-Type: application/json.' },
  { id: 'unauthorized', status: '401', when: 'API Key tidak ada atau tidak valid', action: 'Kirim X-API-Key yang aktif dan gunakan key untuk environment yang benar.' },
  { id: 'not-found', status: '404', when: 'QRIS, rekening aktif, atau invoice tidak ditemukan', action: 'Periksa ID dan pastikan resource berada di environment API Key.' },
  { id: 'conflict-invoice', status: '409', when: 'invoice_id sudah digunakan', action: 'Untuk order baru, buat invoice_id baru. Setelah timeout, cek status invoice yang sama sebelum mengulang create.' },
  { id: 'conflict-amount', status: '409', when: 'Nominal akhir QRIS atau transfer rekening sudah dipakai, atau semua kode sedang terpakai', action: 'Coba lagi setelah order selesai atau gunakan unique_code lain.' },
  { id: 'too-large', status: '413', when: 'Body request melebihi batas 32 KB', action: 'Kirim body JSON yang lebih kecil.' },
  { id: 'invalid-payment-config', status: '422', when: 'Payload QRIS tidak valid atau rekening belum memiliki nomor lengkap', action: 'Perbaiki payload QRIS atau lengkapi nomor rekening tujuan.' },
  { id: 'qris-unavailable', status: '503', when: 'Profil QRIS belum aktif/tersedia pada environment tersebut', action: 'Aktifkan dan validasi profil QRIS di environment yang terikat dengan API Key.' },
  { id: 'server-error', status: '500', when: 'Terjadi kegagalan internal', action: 'Jangan menganggap pembayaran berhasil; catat request dan coba lagi dengan backoff.' }
]

export function ApiDocsView() {
  const [activeSection, setActiveSection] = useState('introduction')
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(navigation.map(group => [group.title, true]))
  )
  const environment = getEnvironment()
  const serverOrigin = window.location.origin
  const apiEndpoint = `${serverOrigin}/api/v1`

  const scrollToSection = (id: string) => {
    setActiveSection(id)
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="flex flex-col gap-4 px-4 py-4 md:py-6 lg:px-6">
      <div>
        <h1 className="text-2xl font-semibold">API Docs</h1>
        <p className="text-muted-foreground mt-1 text-sm">
          Panduan integrasi REST, transfer rekening, webhook, dan listener untuk Sandbox maupun Production.
        </p>
      </div>
      <div className="grid items-start gap-4 lg:grid-cols-[230px_minmax(0,1fr)]">
        <nav
          aria-label="Navigasi dokumentasi API"
          className="bg-card top-16 max-h-[calc(100vh-5rem)] overflow-y-auto rounded-lg border p-3 lg:sticky"
        >
          {navigation.map(group => (
            <div key={group.title} className="mb-2">
              <button
                type="button"
                aria-expanded={Boolean(openGroups[group.title])}
                onClick={() => setOpenGroups(current => ({
                  ...current,
                  [group.title]: !current[group.title]
                }))}
                className="hover:bg-muted flex w-full items-center justify-between rounded-md px-2 py-2 text-left text-sm font-semibold"
              >
                {group.title}
                <IconChevronDown
                  className={`size-4 transition-transform ${openGroups[group.title] ? 'rotate-180' : ''}`}
                />
              </button>
              {openGroups[group.title] ? (
                <ul className="ml-3 space-y-0.5 border-l pl-2">
                  {group.sections.map(section => (
                    <li key={section.id}>
                      <button
                        type="button"
                        aria-current={activeSection === section.id ? 'location' : undefined}
                        onClick={() => scrollToSection(section.id)}
                        className={`w-full rounded-md px-2 py-1.5 text-left text-sm ${
                          activeSection === section.id
                            ? 'bg-primary/10 text-primary font-medium'
                            : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                        }`}
                      >
                        {section.label}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ))}
        </nav>

        <main className="min-w-0 space-y-4">
          <DocSection
            id="introduction"
            title="Introduction"
            description="Gateway menerima permintaan order dari backend aplikasi Anda dan membantu menyajikan instruksi pembayaran."
          >
            <p>
              REST API mendukung pembuatan order QRIS dan transfer ke rekening aktif. API Key menentukan
              environment order; Sandbox dan Production memiliki data, QRIS, rekening, webhook, dan key terpisah.
            </p>
            <p>
              Status order dapat diperiksa lewat polling atau diterima melalui Outbound Webhook. Listener Android
              dapat mencatat mutasi notifikasi, tetapi pencocokannya bersifat heuristik dan bukan settlement resmi.
            </p>
          </DocSection>

          <DocSection
            id="authentication"
            title="Authentication"
            description={`Gunakan API Key REST untuk environment ${environment} yang sedang dipilih.`}
          >
            <p>
              Semua endpoint REST di bawah ini membutuhkan header <code>X-API-Key</code>. Key terikat pada
              environment saat diterbitkan sehingga tidak perlu mengirim header environment tambahan.
            </p>
            <CodeBlock>{`API_ENDPOINT=${apiEndpoint}
X-API-Key: qpk_sandbox_...`}</CodeBlock>
            <p>
              Listener memakai kredensial berbeda, yaitu <code>Authorization: Bearer &lt;listener-key&gt;</code>.
              Jangan menggunakan Listener API Key untuk endpoint REST.
            </p>
            <p>
              Contoh REST memakai <code>$API_ENDPOINT</code> dari halaman API Key. Hosted checkout memakai
              origin gateway terpisah, bukan base URL REST.
            </p>
            <p>
              API Key adalah kredensial backend. Jangan menaruhnya di browser, aplikasi mobile pengguna, bundle
              frontend, atau repositori. Browser/mobile sebaiknya memanggil backend aplikasi Anda; backend tersebut
              yang menghubungi Gateway.
            </p>
          </DocSection>

          <DocSection id="flow" title="Flow Overview">
            <ol className="list-inside list-decimal space-y-2">
              <li>Siapkan profil QRIS dan rekening aktif pada environment yang akan digunakan.</li>
              <li>Buat API Key pada halaman API Key dan simpan secret di konfigurasi backend integrator.</li>
              <li>Untuk transfer, ambil daftar rekening aktif; buat order dengan metode dan rekening tujuan.</li>
              <li>Pilih alur direct untuk menampilkan instruksi dari respons, atau hosted untuk membuka checkout URL di tab baru.</li>
              <li>Terima Webhook atau polling status hingga order menjadi PAID; deduplikasi berdasarkan invoice/event.</li>
            </ol>
          </DocSection>

          <DocSection id="setup" title="Setup" description="Uji end-to-end di Sandbox sebelum mengaktifkan Production.">
            <ol className="list-inside list-decimal space-y-2">
              <li>
                Di menu QRIS merchant, buat/aktifkan profil QRIS dan catat ID empat digitnya. Di menu Rekening,
                aktifkan rekening dan pastikan nomor lengkap telah diatur.
              </li>
              <li>
                Pilih Sandbox pada dashboard, lalu buat API Key REST. Di halaman API Key tersedia URL endpoint
                lengkap yang mengikuti origin dashboard.
              </li>
              <li>
                Simpan key sebagai secret di server aplikasi, misalnya <code>QRIS_API_KEY</code>. Jangan kirim
                key ke perangkat pengguna.
              </li>
              <li>
                Buat order uji, pastikan instruksi yang tampil sesuai, lalu lakukan pembayaran uji dan periksa
                status atau webhook.
              </li>
              <li>
                Sebelum Production, siapkan profil QRIS, rekening, key, dan webhook Production secara terpisah.
                API Key Production tidak dapat mengakses data Sandbox.
              </li>
              <li>
                Untuk hosted checkout, atur <code>PUBLIC_BASE_URL</code> pada server dan tambahkan origin aplikasi
                di bagian domain redirect menu API Key pada environment terkait.
              </li>
            </ol>
          </DocSection>

          <DocSection id="amounts" title="Amount and Unique Code">
            <ul className="list-inside list-disc space-y-2">
              <li><code>amount</code> adalah nominal dasar sebagai integer positif atau string digit tanpa pemisah.</li>
              <li>QRIS dan transfer rekening menggunakan kode unik acak 1 sampai 999 jika <code>unique_code</code> tidak dikirim.</li>
              <li><code>unique_code</code> dapat ditentukan sendiri dengan integer 1 sampai 999 untuk order dengan <code>payment_method</code> yang sudah dipatok.</li>
              <li>Nominal akhir QRIS maupun rekening adalah nominal dasar ditambah kode unik; nominal akhir pada order pending tidak dapat dipakai ulang dalam environment yang sama.</li>
              <li>Format seperti <code>&quot;50.000&quot;</code> ditolak karena pemisah ribuan ambigu. Tidak ada konfigurasi biaya/harga layanan pada API.</li>
            </ul>
          </DocSection>

          <DocSection
            id="checkout-modes"
            title="Direct vs Hosted Checkout"
            description="Direct tetap menjadi mode default dan tidak membuat payment page tambahan."
          >
            <div className="space-y-2">
              <h3 className="font-semibold">Direct / embedded</h3>
              <p>
                Buat order seperti biasa, lalu tampilkan <code>qr_data_url</code> atau instruksi rekening beserta
                nominal di halaman aplikasi Anda. Jika <code>checkout_mode</code> tidak dikirim, perilaku ini tetap
                digunakan dan respons tidak berisi <code>checkout_url</code>.
              </p>
            </div>
            <div className="space-y-2">
              <h3 className="font-semibold">Hosted payment page (opsional)</h3>
              <p>
                Kirim <code>checkout_mode: &quot;hosted&quot;</code> dan <code>return_url</code> saat membuat order.
                Jika <code>payment_method</code> dikirim, metode tetap dipatok agar integrasi yang sudah ada tidak
                berubah. Jika tidak dikirim, pelanggan memilih QRIS atau transfer di halaman hosted. Sertakan
                <code> account_id</code> untuk mematok rekening transfer; jika tidak, pelanggan memilih rekening aktif.
              </p>
              <p>
                Simpan <code>checkout_url</code> di record invoice aplikasi Anda. Jika pelanggan menutup tab, buka
                URL yang sama selama tagihan belum kedaluwarsa—jangan membuat order baru hanya karena halaman ditutup.
              </p>
              <CodeBlock>{`<a href={order.checkout_url} target="_blank" rel="noopener noreferrer">
  Checkout / Lanjutkan pembayaran
</a>`}</CodeBlock>
              <p>
                Saat status terkonfirmasi PAID, halaman akan kembali ke <code>return_url</code> dengan
                <code> payment_status=PAID</code> dan <code>invoice_id</code>. Origin URL harus didaftarkan pada
                allowlist di menu API Key untuk environment terkait. Redirect bebas ditolak.
              </p>
              <p>
                Branding hosted checkout dapat diatur di menu API Key per environment: nama merchant, logo raster,
                dan warna aksen. Tampilan tetap memakai template gateway; nominal, status, expiry, QRIS, dan detail
                rekening tidak dapat diedit lewat branding. Gambar logo dibatasi PNG/JPG/WebP hingga 1 MB.
              </p>
            </div>
            <p>
              URL checkout adalah bearer secret: jangan menaruh API Key di URL atau log publik. Link aktif sampai
              order kedaluwarsa. Jika link hilang/terkompromi, rotasi link mencabut URL lama.
            </p>
          </DocSection>
          <DocSection
            id="payment-link"
            title="PaymentLink"
            description="Tagihan nominal tetap yang dibuat dari dashboard dan dibagikan sebagai tautan."
          >
            <p>
              Buat PaymentLink melalui menu PaymentLink di dashboard. Invoice ID dibuat otomatis dan deskripsi
              bersifat opsional. Pelanggan memakai halaman hosted yang sama untuk memilih QRIS atau rekening aktif.
              PaymentLink menggunakan satu order; pilihan QRIS tetap memakai nominal tetap tanpa kode unik,
              sedangkan transfer rekening mendapat kode unik 1 sampai 999 seperti order rekening lainnya.
            </p>
            <p>
              Link berlaku mengikuti TTL order. Daftar PaymentLink menampilkan status dan masa berlaku. Jika URL
              hilang, terbitkan URL baru dari daftar untuk mencabut token sebelumnya. Pembatalan PaymentLink menutup
              order yang masih pending. Mengunjungi ulang link yang sama melanjutkan tagihan yang sama, bukan membuat
              tagihan kedua.
            </p>
            <p>
              Integrasi dapat membatalkan order API yang masih menunggu melalui
              <code>POST /api/v1/orders/{'{invoice_id}'}/cancel</code>. Order ditutup sebagai <code>EXPIRED</code>,
              reservasi nominal unik dilepas, dan order yang sudah dibayar tidak dapat dibatalkan.
            </p>
            <p>
              PaymentLink berbeda dari Branding checkout: pengaturan branding hanya mengubah nama merchant, logo,
              dan warna halaman hosted; tidak membuat tagihan.
            </p>
          </DocSection>
          <DocSection id="endpoints" title="Available Endpoints">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="border-b text-xs uppercase text-muted-foreground">
                  <tr><th className="py-2 pr-3">Method</th><th className="py-2 pr-3">Path</th><th className="py-2">Tujuan</th></tr>
                </thead>
                <tbody className="divide-y">
                  <tr><td className="py-2 pr-3">GET</td><td className="py-2 pr-3"><code>/api/v1/accounts</code></td><td className="py-2">Daftar rekening aktif pada environment key.</td></tr>
                  <tr><td className="py-2 pr-3">POST</td><td className="py-2 pr-3"><code>/api/v1/orders</code></td><td className="py-2">Buat order QRIS atau transfer rekening.</td></tr>
                  <tr><td className="py-2 pr-3">GET</td><td className="py-2 pr-3"><code>/api/v1/orders/{'{invoice_id}'}</code></td><td className="py-2">Ambil status dan detail order.</td></tr>
                  <tr><td className="py-2 pr-3">POST</td><td className="py-2 pr-3"><code>/api/v1/orders/{'{invoice_id}'}/checkout-link</code></td><td className="py-2">Rotasi URL hosted untuk order pending.</td></tr>
                  <tr><td className="py-2 pr-3">GET</td><td className="py-2 pr-3"><code>/api/public/checkout/{'{token}'}</code></td><td className="py-2">Ambil instruksi hosted checkout; token di URL menjadi akses.</td></tr>
                  <tr><td className="py-2 pr-3">POST</td><td className="py-2 pr-3"><code>/api/public/checkout/{'{token}'}/select-method</code></td><td className="py-2">Pilih QRIS atau transfer; transfer menerima account_id.</td></tr>
                  <tr><td className="py-2 pr-3">GET</td><td className="py-2 pr-3"><code>/api/public/checkout/{'{token}'}/status</code></td><td className="py-2">Polling status hosted checkout; tidak memerlukan API Key.</td></tr>
                </tbody>
              </table>
            </div>
            <p>
              Base URL REST pada halaman API Key berakhir dengan <code>/api/v1</code>. Endpoint hosted checkout
              berada di origin gateway dan ditampilkan terpisah pada contoh terkait.
            </p>
          </DocSection>

          <DocSection
            id="accounts"
            title="Available Accounts"
            description="Endpoint ini hanya mengembalikan rekening aktif yang sudah memiliki nomor lengkap di environment API Key; nomor lengkap tidak dikirim pada daftar."
          >
            <CodeBlock>{`GET ${apiEndpoint}/accounts
X-API-Key: $QRIS_API_KEY`}</CodeBlock>
            <CodeBlock>{`[
  {
    "id": "ACCOUNT_ID",
    "name": "BCA Operasional",
    "bank": "BCA",
    "account_number_masked": "****7890"
  }
]`}</CodeBlock>
            <p>
              Gunakan <code>id</code> sebagai <code>account_id</code> saat membuat order transfer. Nomor rekening
              lengkap diberikan dalam respons order yang terautentikasi agar backend aplikasi dapat menyajikan
              instruksi transfer. Jika tidak ada rekening yang memenuhi syarat, responsnya adalah array kosong.
            </p>
          </DocSection>

          <DocSection id="create-order" title="Create Order" description="Semua request menggunakan JSON dan X-API-Key.">
            <h3 className="font-semibold">QRIS</h3>
            <p>
              <code>qris_id</code> wajib berisi ID empat digit dari profil QRIS. <code>payment_method</code> boleh
              tidak dikirim karena default-nya adalah <code>qris</code> untuk direct/embedded. Pada hosted, jika
              tidak dikirim pelanggan memilih metode pada halaman checkout.
            </p>
            <CodeBlock>{qrisRequest}</CodeBlock>
            <h3 className="font-semibold">Transfer rekening</h3>
            <p>
              Ambil ID dari <code>GET /api/v1/accounts</code>. Rekening harus aktif dan sudah mempunyai nomor
              lengkap pada environment API Key.
            </p>
            <CodeBlock>{accountRequest}</CodeBlock>
            <p>
              <code>invoice_id</code> harus unik dalam environment, 1 sampai 80 karakter yang terdiri dari huruf,
              angka, titik, garis bawah, atau tanda hubung. Respons QRIS dan transfer memuat <code>amount</code>
              final, <code>base_amount</code>, dan <code>unique_code</code>. Transfer tidak menghasilkan gambar QR.
            </p>
          </DocSection>

          <DocSection
            id="hosted-checkout"
            title="Hosted Payment Page"
            description="Mode ini opsional. Tanpa checkout_mode hosted, order tetap memakai alur direct yang sudah ada."
          >
            <p>
              Daftarkan origin aplikasi, misalnya <code>https://shop.example</code>, di bagian domain redirect menu
              API Key. Atur <code>PUBLIC_BASE_URL</code> server ke origin gateway; link production wajib HTTPS.
              Untuk setiap order hosted, kirim return URL lengkap yang origin-nya sudah diizinkan.
            </p>
            <CodeBlock>{hostedRequest}</CodeBlock>
            <p>
              Response hosted menambahkan <code>checkout_mode</code> dan <code>checkout_url</code>. URL dibuat
              satu kali untuk order itu; simpan di backend aplikasi agar halaman yang sama dapat dibuka kembali.
              Request di atas mengunci metode transfer yang sudah dipilih.
            </p>
            <CodeBlock>{`{
  "invoice_id": "INV-2003",
  "payment_method": "account",
  "amount": 75000,
  "status": "PENDING",
  "checkout_mode": "hosted",
  "checkout_url": "${serverOrigin}/#/pay/<opaque-token>"
}`}</CodeBlock>
            <p>
  Untuk alur ala Snap, jangan kirim <code>payment_method</code>. Hosted session menunggu pelanggan
  memilih QRIS atau rekening, sedangkan invoice yang sama dapat langsung dipoll:
            </p>
            <CodeBlock>{hostedChoiceRequest}</CodeBlock>
            <CodeBlock>{`{
  "invoice_id": "INV-2004",
  "amount": 75000,
  "payment_method": null,
  "status": "PENDING",
  "checkout_mode": "hosted",
  "checkout_url": "${serverOrigin}/#/pay/<opaque-token>"
}`}</CodeBlock>
            <p>
  Pelanggan memilih QRIS atau rekening aktif pada halaman. QRIS memakai nominal tetap pada PaymentLink dashboard;
  transfer rekening memakai kode unik 1 sampai 999. Jika <code>account_id</code> disertakan pada
  request tanpa metode, pilihan rekening transfer dipatok ke rekening tersebut.
            </p>
            <p>
  Halaman hosted menampilkan QRIS PNG atau detail rekening, lalu memeriksa status secara berkala.
              Setelah listener atau admin mengonfirmasi order sebagai <code>PAID</code>, halaman mengarahkan
              pelanggan kembali dengan query <code>payment_status</code> dan <code>invoice_id</code>. Jangan
              menandai pembayaran lunas hanya karena browser kembali ke aplikasi; verifikasi status melalui API
              atau webhook.
            </p>
            <p>
              Jika URL hilang atau terkompromi, panggil endpoint rotasi dengan API Key. Rotasi hanya tersedia
              untuk order hosted yang pending dan belum kedaluwarsa, serta langsung mencabut token sebelumnya:
            </p>
            <CodeBlock>{`POST ${apiEndpoint}/orders/INV-2003/checkout-link
X-API-Key: $QRIS_API_KEY`}</CodeBlock>
            <p>
              Endpoint publik checkout menggunakan token sebagai bearer credential dan mengembalikan data minimal
              yang diperlukan untuk membayar. Untuk memilih metode pada sesi yang belum dipilih, halaman checkout
              mengirim <code>POST /api/public/checkout/{'{token}'}/select-method</code> dengan
              <code> payment_method</code> (`qris` atau `account`) dan, untuk transfer, <code>account_id</code>.
              Jangan mengirim token ke analitik atau log yang dapat diakses publik.
              Setelah order kedaluwarsa, buat order baru dari aplikasi jika pelanggan ingin mencoba lagi.
            </p>
          </DocSection>

          <DocSection id="qris-image" title="QRIS Image">
            <p>
              Gateway membentuk payload QRIS dinamis dan merendernya menjadi PNG di server. Respons
              <code> POST /api/v1/orders</code> berisi <code>qr_data_url</code> dengan format
              <code> data:image/png;base64,...</code>; respons tidak mengharuskan aplikasi membuat QR dari payload.
            </p>
            <CodeBlock>{`{
  "payment_method": "qris",
  "amount": 50137,
  "base_amount": 50000,
  "unique_code": 137,
  "qr_data_url": "data:image/png;base64,..."
}`}</CodeBlock>
            <p>Di web, tampilkan langsung sebagai gambar:</p>
            <CodeBlock>{`<img src={order.qr_data_url} alt="QR pembayaran" />`}</CodeBlock>
            <p>
              Simpan nilai <code>qr_data_url</code> dari respons create untuk menampilkan QR selama pembayaran.
              Endpoint status sengaja tidak mengirim ulang gambar base64 agar polling tetap ringan.
            </p>
          </DocSection>

          <DocSection id="order-status" title="Order Status">
            <p>
              Poll status memakai invoice yang sama dengan order. Gunakan interval wajar dan hentikan polling
              setelah status terminal <code>PAID</code> atau <code>EXPIRED</code>.
            </p>
            <CodeBlock>{`GET ${apiEndpoint}/orders/INV-2001
X-API-Key: $QRIS_API_KEY`}</CodeBlock>
            <CodeBlock>{`{
  "invoice_id": "INV-2001",
  "amount": 50137,
  "payment_method": "qris",
  "status": "PENDING",
  "expires_at": "2026-12-05T05:00:00.000Z",
  "paid_at": null,
  "payment_source": null
}`}</CodeBlock>
            <p>
              Untuk order transfer, respons status juga memuat snapshot <code>account_id</code>,
              <code> account_name</code>, <code>account_bank</code>, dan <code>account_number</code>. Informasi
              tersebut dipakai backend integrator untuk menampilkan instruksi yang sama setelah halaman dimuat ulang.
            </p>
          </DocSection>

          <DocSection id="webhook" title="Webhook" description="Webhook memberi notifikasi saat order berhasil ditandai lunas.">
            <ol className="list-inside list-decimal space-y-2">
              <li>Di menu Webhook, daftarkan endpoint HTTPS dan secret minimal 16 karakter pada environment yang sesuai.</li>
              <li>Gateway mengirim event <code>payment.succeeded</code> dengan header <code>x-event-id</code> dan <code>x-signature</code>.</li>
              <li>Verifikasi HMAC-SHA256 pada raw request body sebelum memproses event.</li>
              <li>Simpan <code>x-event-id</code> untuk deduplikasi. Jika event ID sudah diproses, jangan memproses pembayaran dua kali.</li>
            </ol>
            <CodeBlock>{webhookVerification}</CodeBlock>
            <p>Contoh body event:</p>
            <CodeBlock>{`{
  "id": "EVENT_ID",
  "event": "payment.succeeded",
  "invoice_id": "INV-2001",
  "amount": 50137,
  "paid_at": "2026-12-05T04:30:00.000Z",
  "environment": "sandbox",
  "payment_source": "DANA",
  "payment_method": "qris",
  "qris_id": "4821",
  "qris_name": "QRIS Toko",
  "account_id": null,
  "account_name": null,
  "account_bank": null,
  "verification_method": "android_listener"
}`}</CodeBlock>
            <p>
              Webhook hanya dikirim untuk invoice yang dibuat melalui REST API dan sudah berstatus PAID. Listener Android atau konfirmasi manual admin dapat melunasi invoice API dan memicu webhook. Invoice dashboard/PaymentLink tidak mengirim webhook. URL penerima harus merespons langsung tanpa redirect; pengiriman hanya satu kali, tanpa retry otomatis. Gunakan Delivery History dan polling REST untuk memeriksa status.
            </p>
          </DocSection>

          <DocSection id="listener" title="Mobile App Listener">
            <p>
              Listener key berbeda dari REST API Key. Buat key atau QR pairing di halaman API Key, pilih
              environment yang sama dengan order, lalu masukkan URL server di perangkat.
            </p>
            <div className="space-y-2">
              <p><code>GET /api/listener/{'{environment}'}/health</code> memeriksa koneksi.</p>
              <p><code>GET /api/listener/{'{environment}'}/accounts</code> mengambil rekening aktif untuk pemetaan mutasi.</p>
              <p><code>POST /api/listener/{'{environment}'}/mutations</code> mengirim mutasi masuk.</p>
            </div>
            <CodeBlock>{`Authorization: Bearer $LISTENER_API_KEY
Content-Type: application/json

{
  "reference": "bank-tx-123",
  "amount": 75000,
  "source": "BCA",
  "occurred_at": "2026-12-05T04:30:00.000Z",
  "account_id": "ACCOUNT_ID"
}`}</CodeBlock>
            <p>
              Mutasi harus berisi referensi dan nominal positif. Untuk mencocokkan order transfer, kirim
              <code> account_id</code> rekening yang menerima dana. Respons <code>202</code> dapat berisi
              <code> matched: false</code> jika tidak ada order yang cocok atau kecocokan ambigu; jangan menganggap
              respons diterima sebagai bukti pembayaran.
            </p>
            <p>
              Pembacaan notifikasi bersifat heuristik. Isi notifikasi tidak diperlakukan sebagai settlement resmi;
              uji pada Sandbox dan sediakan pemeriksaan admin atau integrasi acquirer resmi.
            </p>
          </DocSection>

          <DocSection id="errors" title="Error Handling" description="Error REST menggunakan JSON { error: string }.">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="border-b text-xs uppercase text-muted-foreground">
                  <tr><th className="py-2 pr-3">HTTP</th><th className="py-2 pr-3">Penyebab umum</th><th className="py-2">Tindakan</th></tr>
                </thead>
                <tbody className="divide-y">
                  {errors.map(error => (
                    <tr key={error.id}>
                      <td className="py-2 pr-3 font-mono">{error.status}</td>
                      <td className="py-2 pr-3">{error.when}</td>
                      <td className="py-2">{error.action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p>
              Detail pesan server ada pada field <code>error</code>. Listener memiliki respons tersendiri:
              <code> 202</code> berarti mutasi diterima tetapi dapat belum cocok, <code>200</code> dengan
              <code> duplicate: true</code> berarti referensi sudah pernah diterima, <code>400</code> untuk
              payload tidak valid, <code>401</code> untuk key salah, dan <code>503</code> bila listener belum
              dikonfigurasi.
            </p>
            <p>
              Pada kegagalan jaringan atau HTTP <code>5xx</code>, gunakan retry terbatas dengan exponential
              backoff dan pertahankan <code>invoice_id</code> yang sama hanya untuk membaca order yang sudah dibuat.
              Jangan membuat order pembayaran baru secara otomatis tanpa memastikan hasil request sebelumnya.
            </p>
          </DocSection>

          <DocSection id="security" title="Security Notes">
            <ul className="list-inside list-disc space-y-2">
              <li>Simpan API Key di secret manager atau environment backend; cabut dan buat ulang key jika terungkap.</li>
              <li>Gunakan key Sandbox untuk pengujian dan key Production hanya di server Production.</li>
              <li>Gunakan HTTPS untuk koneksi aplikasi dan endpoint Webhook.</li>
              <li>Validasi signature webhook dari raw body dan deduplikasi event sebelum mengubah status internal aplikasi.</li>
              <li>Simpan <code>DATA_ENCRYPTION_KEY</code> di secret manager dan cadangkan terpisah dari database.</li>
              <li>Listener dan pencocokan nominal adalah otomasi heuristik; untuk jaminan settlement gunakan API acquirer resmi.</li>
            </ul>
          </DocSection>
        </main>
      </div>
    </div>
  )
}
