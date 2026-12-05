import { Link } from 'react-router-dom'
import { IconArrowUpRight, IconBuildingBank, IconCode, IconQrcode } from '@tabler/icons-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

const highlights = [
  {
    icon: <IconQrcode className="size-5" />,
    title: 'Pembayaran QRIS',
    description: 'Buat QRIS dinamis dan tampilkan gambarnya langsung di aplikasi integrasi.'
  },
  {
    icon: <IconBuildingBank className="size-5" />,
    title: 'Transfer rekening',
    description: 'Tampilkan instruksi transfer ke rekening merchant dan pantau mutasi masuk.'
  },
  {
    icon: <IconCode className="size-5" />,
    title: 'API dan checkout',
    description: 'Pilih integrasi langsung atau hosted checkout yang bisa diberi branding merchant.'
  }
]

export function LandingView() {
  return (
    <main className="bg-background min-h-svh">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 sm:px-8">
        <Link to="/" className="flex items-center gap-2 font-semibold" aria-label="QRIS Gateway beranda">
          <span className="bg-primary text-primary-foreground flex size-9 items-center justify-center rounded-lg">Q</span>
          <span>QRIS Gateway</span>
        </Link>
        <nav className="flex items-center gap-2">
          <Button asChild variant="ghost"><Link to="/docs">API Docs</Link></Button>
          <Button asChild><Link to="/login">Masuk dashboard</Link></Button>
        </nav>
      </header>

      <section className="mx-auto grid max-w-6xl items-center gap-10 px-5 py-16 sm:px-8 md:grid-cols-[1.1fr_0.9fr] md:py-24">
        <div className="space-y-6">
          <p className="text-primary text-sm font-semibold tracking-wide">GATEWAY PEMBAYARAN UNTUK INTEGRASI ANDA</p>
          <h1 className="max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">
            Kelola pembayaran QRIS dan transfer dengan satu API.
          </h1>
          <p className="text-muted-foreground max-w-xl text-lg leading-7">
            Buat transaksi, berikan instruksi pembayaran langsung di aplikasi Anda, atau gunakan hosted checkout opsional.
            Konfirmasi transaksi mengikuti listener dan pemeriksaan operasional Anda.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link to="/docs">Baca API Docs <IconArrowUpRight className="size-4" /></Link>
            </Button>
            <Button asChild size="lg" variant="outline"><Link to="/login">Buka dashboard</Link></Button>
          </div>
        </div>
        <div className="grid gap-3">
          {highlights.map(item => (
            <Card key={item.title}>
              <CardHeader className="flex flex-row items-center gap-3 space-y-0 pb-2">
                <span className="bg-primary/10 text-primary flex size-10 items-center justify-center rounded-lg">{item.icon}</span>
                <CardTitle className="text-base">{item.title}</CardTitle>
              </CardHeader>
              <CardContent className="text-muted-foreground pl-[4.25rem] text-sm">{item.description}</CardContent>
            </Card>
          ))}
        </div>
      </section>

      <footer className="text-muted-foreground border-t px-5 py-6 text-center text-xs">
        QRIS Gateway · Integrasi pembayaran dengan QRIS dan transfer rekening
      </footer>
    </main>
  )
}
