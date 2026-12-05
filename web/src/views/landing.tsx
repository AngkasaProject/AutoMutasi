import { Link } from 'react-router-dom'
import {
  IconArrowDownRight,
  IconArrowUpRight,
  IconBuildingBank,
  IconCheck,
  IconCode,
  IconDeviceMobile,
  IconQrcode,
  IconReceipt2,
  IconWebhook
} from '@tabler/icons-react'

import { Button } from '@/components/ui/button'

const capabilities = [
  {
    icon: <IconQrcode className="size-5" />,
    number: '01',
    title: 'QRIS dinamis',
    description: 'Buat instruksi pembayaran QRIS dari API dan tampilkan di alur checkout Anda.'
  },
  {
    icon: <IconBuildingBank className="size-5" />,
    number: '02',
    title: 'Transfer rekening',
    description: 'Kelola rekening tujuan, nominal unik, dan pencatatan mutasi masuk.'
  },
  {
    icon: <IconCode className="size-5" />,
    number: '03',
    title: 'Integrasi yang fleksibel',
    description: 'Gunakan REST API atau hosted checkout dengan tampilan merchant Anda.'
  }
]

const flow = [
  {
    number: '01',
    title: 'Buat transaksi',
    description: 'Aplikasi Anda membuat order melalui API dan menerima instruksi pembayaran.'
  },
  {
    number: '02',
    title: 'Terima notifikasi',
    description: 'Listener Android meneruskan notifikasi transaksi dari aplikasi mobile banking.'
  },
  {
    number: '03',
    title: 'Periksa status',
    description: 'Status tersedia melalui polling API; webhook dikirim satu kali sebagai notifikasi.'
  }
]

export function LandingView() {
  return (
    <main className="min-h-svh overflow-hidden bg-[#f7f8f6] text-slate-950">
      <header className="relative z-10 mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8 lg:px-10">
        <Link to="/" className="flex items-center gap-3" aria-label="AutoMutasi beranda">
          <img
            src="/automutasi-icon.png"
            alt=""
            className="size-10 rounded-xl bg-white object-contain p-0.5 shadow-sm"
          />
          <span className="text-[15px] font-black tracking-[-0.04em]">AutoMutasi</span>
        </Link>
        <nav className="flex items-center gap-2 sm:gap-3" aria-label="Navigasi utama">
          <Button asChild variant="ghost" className="hidden text-slate-600 sm:inline-flex">
            <Link to="/docs">Dokumentasi</Link>
          </Button>
          <Button asChild className="rounded-full bg-emerald-950 px-5 text-white hover:bg-emerald-900">
            <Link to="/login">
              Masuk dashboard
              <IconArrowUpRight className="size-4" />
            </Link>
          </Button>
        </nav>
      </header>

      <section className="relative mx-auto grid max-w-7xl items-center gap-14 px-5 pb-20 pt-12 sm:px-8 sm:pt-16 md:grid-cols-[1fr_0.92fr] md:gap-10 md:pb-28 md:pt-20 lg:gap-20 lg:px-10">
        <div className="pointer-events-none absolute -right-36 -top-20 size-[34rem] rounded-full bg-emerald-200/30 blur-3xl" />
        <div className="relative z-10 max-w-2xl">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-emerald-900/10 bg-white/80 px-3 py-1.5 text-xs font-medium text-emerald-950 shadow-sm">
            <span className="size-1.5 rounded-full bg-emerald-600" />
            QRIS · TRANSFER · REST API
          </div>
          <h1 className="text-4xl font-black leading-[1.08] tracking-[-0.045em] text-slate-950 sm:text-5xl md:text-6xl lg:text-[4.25rem]">
            Alur pembayaran yang{' '}
            <span className="text-emerald-800">tetap milik Anda.</span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
            Kelola order QRIS dan transfer dari satu API. Sambungkan ke aplikasi Anda, atau gunakan hosted checkout
            yang bisa disesuaikan dengan brand merchant.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Button
              asChild
              size="lg"
              className="h-12 rounded-full bg-emerald-800 px-6 text-white shadow-lg shadow-emerald-950/10 hover:bg-emerald-900"
            >
              <Link to="/docs">
                Mulai dari API Docs
                <IconArrowUpRight className="size-4" />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline" className="h-12 rounded-full border-slate-300 bg-white/70 px-6">
              <Link to="/login">Lihat dashboard</Link>
            </Button>
          </div>
          <div className="mt-8 flex items-start gap-3 border-l-2 border-emerald-700/30 pl-4">
            <IconDeviceMobile className="mt-0.5 size-4 shrink-0 text-emerald-800" />
            <p className="max-w-lg text-xs leading-5 text-slate-500 sm:text-sm">
              Konfirmasi transfer bersumber dari notifikasi aplikasi mobile banking dan tetap dapat ditinjau admin.
              Bukan koneksi langsung ke acquirer.
            </p>
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-[34rem] md:ml-auto">
          <div className="absolute -left-7 top-16 z-10 hidden items-center gap-2 rounded-2xl border border-white/80 bg-white px-4 py-3 shadow-xl shadow-slate-900/10 sm:flex">
            <span className="flex size-8 items-center justify-center rounded-full bg-emerald-100 text-emerald-800">
              <IconCheck className="size-4" />
            </span>
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Integrasi</p>
              <p className="text-xs font-semibold text-slate-800">REST API</p>
            </div>
          </div>
          <div className="absolute -bottom-5 -right-3 z-10 flex items-center gap-2 rounded-2xl border border-white/80 bg-white px-4 py-3 shadow-xl shadow-slate-900/10 sm:right-0">
            <span className="flex size-8 items-center justify-center rounded-full bg-amber-100 text-amber-800">
              <IconArrowDownRight className="size-4" />
            </span>
            <div>
              <p className="text-[10px] font-medium uppercase tracking-wide text-slate-400">Status order</p>
              <p className="text-xs font-semibold text-slate-800">Polling tersedia</p>
            </div>
          </div>

          <div className="relative overflow-hidden rounded-[2rem] bg-[#102c28] p-5 text-white shadow-2xl shadow-emerald-950/20 sm:p-7">
            <div className="absolute -right-16 -top-20 size-64 rounded-full border border-white/10" />
            <div className="absolute -right-5 -top-9 size-44 rounded-full border border-white/10" />
            <div className="absolute bottom-0 left-0 h-48 w-full bg-gradient-to-t from-emerald-900/40 to-transparent" />

            <div className="relative">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-white/10">
                    <IconReceipt2 className="size-4 text-emerald-200" />
                  </span>
                  <div>
                    <p className="text-xs font-medium text-white/60">Contoh alur transaksi</p>
                    <p className="text-sm font-semibold">Checkout</p>
                  </div>
                </div>
                <span className="rounded-full border border-amber-200/20 bg-amber-200/10 px-2.5 py-1 text-[10px] font-medium text-amber-100">
                  MENUNGGU
                </span>
              </div>

              <div className="mt-8 rounded-2xl border border-white/10 bg-white/[0.06] p-5 backdrop-blur-sm sm:p-6">
                <div className="flex items-center justify-between border-b border-white/10 pb-4">
                  <div>
                    <p className="text-[11px] text-white/50">Invoice</p>
                    <p className="mt-1 font-mono text-sm tracking-wide">INV-2026-001</p>
                  </div>
                  <span className="flex size-11 items-center justify-center rounded-xl bg-white text-emerald-950">
                    <IconQrcode className="size-6" />
                  </span>
                </div>
                <div className="py-5">
                  <p className="text-xs text-white/50">Total pembayaran</p>
                  <p className="mt-1 text-3xl font-semibold tracking-tight">Rp125.000</p>
                  <div className="mt-4 flex items-center gap-2 text-xs text-white/70">
                    <IconQrcode className="size-4 text-emerald-200" />
                    QRIS merchant
                  </div>
                </div>
                <div className="flex items-center justify-between rounded-xl bg-black/15 px-3.5 py-3 text-xs">
                  <span className="text-white/60">Status order</span>
                  <span className="flex items-center gap-1.5 font-medium text-amber-100">
                    <span className="size-1.5 rounded-full bg-amber-300" />
                    PENDING
                  </span>
                </div>
              </div>

              <div className="mt-4 flex items-center gap-2 rounded-xl border border-white/10 bg-black/10 px-3.5 py-3">
                <IconCode className="size-4 shrink-0 text-emerald-200" />
                <code className="truncate text-[10px] text-white/65 sm:text-xs">
                  POST /api/v1/orders → invoice_id, status
                </code>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="border-y border-slate-200/80 bg-white/65">
        <div className="mx-auto grid max-w-7xl gap-5 px-5 py-7 sm:grid-cols-3 sm:px-8 lg:px-10">
          <div className="flex items-center gap-3 sm:justify-center">
            <IconCode className="size-5 text-emerald-800" />
            <span className="text-sm font-medium text-slate-700">REST API untuk integrasi</span>
          </div>
          <div className="flex items-center gap-3 sm:justify-center">
            <IconWebhook className="size-5 text-emerald-800" />
            <span className="text-sm font-medium text-slate-700">Webhook sekali, polling sebagai fallback</span>
          </div>
          <div className="flex items-center gap-3 sm:justify-center">
            <IconBuildingBank className="size-5 text-emerald-800" />
            <span className="text-sm font-medium text-slate-700">QRIS dan transfer rekening</span>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-24 lg:px-10">
        <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
          <div className="max-w-xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-800">Satu fondasi, beberapa alur</p>
            <h2 className="mt-3 text-3xl font-black tracking-tight text-slate-950 sm:text-4xl">
              Dibuat untuk cara Anda menerima pembayaran.
            </h2>
          </div>
          <p className="max-w-md text-sm leading-6 text-slate-600">
            Pilih metode pembayaran dan pola integrasi yang sesuai dengan produk Anda. Kontrol operasional tetap di dashboard.
          </p>
        </div>

        <div className="mt-10 grid gap-4 md:grid-cols-3">
          {capabilities.map(item => (
            <article
              key={item.number}
              className="group rounded-3xl border border-slate-200 bg-white p-6 transition duration-200 hover:-translate-y-1 hover:border-emerald-800/20 hover:shadow-xl hover:shadow-emerald-950/5 sm:p-7"
            >
              <div className="flex items-center justify-between">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-800 transition group-hover:bg-emerald-800 group-hover:text-white">
                  {item.icon}
                </span>
                <span className="font-mono text-xs text-slate-300">{item.number}</span>
              </div>
              <h3 className="mt-7 text-lg font-bold tracking-tight text-slate-900">{item.title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{item.description}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="bg-[#102c28] text-white">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 sm:py-24 lg:px-10">
          <div className="max-w-xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-emerald-200">Alur yang transparan</p>
            <h2 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">
              Dari request API sampai status pembayaran.
            </h2>
          </div>
          <div className="mt-12 grid gap-8 md:grid-cols-3 md:gap-10">
            {flow.map((step, index) => (
              <div key={step.number} className="relative border-t border-white/15 pt-5">
                <span className="font-mono text-xs text-emerald-200">{step.number}</span>
                <h3 className="mt-4 text-lg font-bold">{step.title}</h3>
                <p className="mt-2 max-w-sm text-sm leading-6 text-white/60">{step.description}</p>
                {index < flow.length - 1 ? (
                  <IconArrowUpRight className="absolute right-0 top-5 hidden size-4 text-emerald-200 md:block" />
                ) : null}
              </div>
            ))}
          </div>
          <div className="mt-12 flex flex-col gap-5 rounded-2xl border border-white/10 bg-white/[0.04] p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
            <div>
              <p className="font-medium">Siap melihat detail integrasinya?</p>
              <p className="mt-1 text-sm text-white/55">Mulai dari endpoint, contoh request, dan status order.</p>
            </div>
            <Button asChild className="rounded-full bg-white px-5 text-emerald-950 hover:bg-emerald-50">
              <Link to="/docs">
                Buka API Docs
                <IconArrowUpRight className="size-4" />
              </Link>
            </Button>
          </div>
          <div className="mt-10 flex flex-col gap-2 border-t border-white/10 pt-5 text-xs text-white/55 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs font-medium text-white/65">AutoMutasi Versi 1.5.0</p>
            <p>
              by{' '}
              <a
                href="https://angkasaproject.web.id"
                target="_blank"
                rel="noreferrer"
                className="font-medium text-emerald-200 underline-offset-4 transition hover:text-white hover:underline"
              >
                Angkasa Project
              </a>
            </p>
          </div>
        </div>
      </section>

    </main>
  )
}
