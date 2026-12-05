import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

const entries = [
  {
    title: 'Buat order',
    method: 'POST /api/v1/orders',
    headers: 'X-API-Key',
    body: '{"invoice_id":"INV-1001","amount":50000,"qris_id":"4821"}',
    note: 'amount adalah nominal dasar. Kode unik acak 1–999 ditambahkan secara default; kirim unique_code bernilai integer 1–999 untuk memilih kode sendiri. amount harus integer positif atau string digit murni; format ambigu seperti "50.000" ditolak. Respons berisi base_amount, unique_code, nominal akhir amount, qris_id, qris_name, qr_data_url, invoice, dan waktu kedaluwarsa.'
  },
  {
    title: 'Polling status',
    method: 'GET /api/v1/orders/INV-1001',
    headers: 'X-API-Key',
    note: 'Status order terikat pada lingkungan API Key dan ID invoice.'
  },
  {
    title: 'Android listener native',
    method: 'POST /api/listener/{environment}/mutations',
    headers: 'Authorization: Bearer <listener-key>',
    body: '{"reference":"wallet-tx-123","amount":50137,"source":"DANA","occurred_at":"2026-03-01T10:00:00.000Z"}',
    note: 'Buat Listener API Key di Developer → API Key, pilih environment yang sama. Cek koneksi: GET /api/listener/{environment}/health. Hanya mutasi yang cocok dengan tepat satu order pending yang otomatis mengubah status menjadi PAID. Sumber aplikasi diteruskan ke status order dan webhook; pencocokan listener bukan bukti settlement acquirer.'
  },
  {
    title: 'Outbound Webhook',
    method: 'Event payment.succeeded',
    headers: 'x-event-id, x-signature (HMAC-SHA256)',
    note: 'Event dikirim memakai header x-event-id dan x-signature (HMAC-SHA256 dari body JSON). Body event memuat environment, qris_id, qris_name, payment_source, dan verification_method.'
  }
]

export function ApiDocsView() {
  return (
    <div className="flex flex-col gap-4 py-4 md:py-6 px-4 lg:px-6">
      <Card>
        <CardHeader>
          <CardTitle>API Docs & Plugin</CardTitle>
          <CardDescription>Referensi endpoint yang tersedia.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {entries.map(e => (
            <div key={e.title}>
              <h3 className="mb-2 font-semibold">{e.title}</h3>
              <p className="mb-1 text-sm"><code className="bg-muted rounded px-1.5 py-0.5 text-xs">{e.method}</code></p>
              {e.headers ? <p className="text-muted-foreground mb-1 text-xs">Header: <code>{e.headers}</code></p> : null}
              {e.body ? (
                <pre className="bg-muted mb-2 overflow-x-auto rounded-md p-3 text-xs"><code>{e.body}</code></pre>
              ) : null}
              <p className="text-muted-foreground text-sm">{e.note}</p>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
