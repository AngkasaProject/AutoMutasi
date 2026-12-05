import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function DocumentsView() {
  const steps = [
    { title: 'Siapkan QRIS', body: 'Tambahkan gambar QRIS merchant pada menu QRIS merchant dan simpan ID empat digitnya.' },
    { title: 'Buat API Key', body: 'Terbitkan key di menu Developer → API Key untuk lingkungan yang sedang aktif.' },
    { title: 'Buat transaksi', body: 'Kirim invoice, nominal dasar, dan QRIS ID ke endpoint order. Sistem menambahkan kode unik 1–999 secara acak; Anda juga dapat memilih kode custom.' },
    { title: 'Verifikasi status', body: 'Poll endpoint status atau terima event Outbound Webhook. Listener Android hanya menghasilkan pencocokan heuristik.' }
  ]
  return (
    <div className="flex flex-col gap-4 py-4 md:py-6 px-4 lg:px-6">
      <Card>
        <CardHeader>
          <CardTitle>Panduan integrasi</CardTitle>
          <CardDescription>Langkah ringkas untuk menghubungkan aplikasi Anda.</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="space-y-4">
            {steps.map((s, i) => (
              <li key={i} className="flex gap-3">
                <span className="bg-primary text-primary-foreground flex size-6 shrink-0 items-center justify-center rounded-full text-xs font-bold">
                  {i + 1}
                </span>
                <div>
                  <p className="font-medium">{s.title}</p>
                  <p className="text-muted-foreground text-sm">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>
    </div>
  )
}
