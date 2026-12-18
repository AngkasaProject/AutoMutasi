import { useEffect, useRef, useState } from 'react'
import { IconBuildingBank, IconCheck, IconCopy, IconLoader2, IconQrcode } from '@tabler/icons-react'

import { api, type PublicCheckout } from '@/lib/api'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

const money = (value: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value || 0)

const formatDate = (value: string) =>
  new Date(value).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })

function colorLuminance(hex: string) {
  const channels = hex.match(/[0-9a-f]{2}/gi)?.map(channel => parseInt(channel, 16) / 255) ?? [0, 0, 0]
  const linear = channels.map(channel => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4)
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

const readableTextColor = (hex: string) => colorLuminance(hex) > 0.179 ? '#111827' : '#ffffff'
const readableAccentColor = (hex: string) => colorLuminance(hex) < 0.18 ? hex : '#111827'

function appReturnUrl(checkout: PublicCheckout) {
  if (!checkout.return_url) return null
  const url = new URL(checkout.return_url)
  url.searchParams.set('payment_status', 'PAID')
  url.searchParams.set('invoice_id', checkout.invoice_id)
  return url.toString()
}

export function CheckoutView({ token }: { token: string }) {
  const [checkout, setCheckout] = useState<PublicCheckout | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [copyError, setCopyError] = useState('')
  const [selectingMethod, setSelectingMethod] = useState('')
  const redirectStarted = useRef(false)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    setCheckout(null)
    redirectStarted.current = false
    api.publicCheckout(token)
      .then(result => {
        if (active) setCheckout(result)
      })
      .catch(reason => {
        if (active) setError(`Halaman pembayaran tidak dapat dimuat: ${(reason as Error).message}`)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [token])

  useEffect(() => {
    if (!token || checkout?.status !== 'PENDING') return
    let active = true
    const timer = window.setInterval(() => {
      api.publicCheckoutStatus(token)
        .then(status => {
          if (active) {
            setError('')
            setCheckout(current => current ? { ...current, ...status } : current)
          }
        })
        .catch(reason => {
          if (active) {
            if ((reason as Error & { status?: number }).status === 404) setCheckout(null)
            setError(`Status pembayaran gagal diperbarui: ${(reason as Error).message}`)
          }
        })
    }, 5000)
    return () => {
      active = false
      window.clearInterval(timer)
    }
  }, [token, checkout?.status])

  useEffect(() => {
    if (checkout?.status !== 'PAID' || !checkout.return_url || redirectStarted.current) return
    redirectStarted.current = true
    const redirectUrl = appReturnUrl(checkout)
    if (!redirectUrl) return
    const timer = window.setTimeout(() => window.location.replace(redirectUrl), 1200)
    return () => window.clearTimeout(timer)
  }, [checkout])

  const copyAccountNumber = async () => {
    if (!checkout?.account_number) return
    try {
      await navigator.clipboard.writeText(checkout.account_number)
      setCopyError('')
    } catch (reason) {
      setCopyError(`Gagal menyalin nomor rekening: ${(reason as Error).message}`)
    }
  }

  const selectMethod = async (method: 'qris' | 'account', accountId?: string) => {
    setSelectingMethod(accountId || method)
    setError('')
    try {
      await api.selectCheckoutMethod(token, method, accountId)
      setCheckout(await api.publicCheckout(token))
    } catch (reason) {
      setError(`Metode pembayaran gagal dipilih: ${(reason as Error).message}`)
    } finally {
      setSelectingMethod('')
    }
  }

  if (loading) {
    return (
      <main className="bg-muted/30 flex min-h-svh items-center justify-center p-4">
        <p className="text-muted-foreground flex items-center gap-2 text-sm">
          <IconLoader2 className="size-4 animate-spin" /> Memuat pembayaran…
        </p>
      </main>
    )
  }

  if (!checkout) {
    return (
      <main className="bg-muted/30 flex min-h-svh items-center justify-center p-4">
        <Card className="w-full max-w-lg">
          <CardHeader>
            <CardTitle>Checkout tidak tersedia</CardTitle>
            <CardDescription>{error || 'Link pembayaran tidak valid atau sudah dicabut.'}</CardDescription>
          </CardHeader>
        </Card>
      </main>
    )
  }

  const expired = checkout.status === 'EXPIRED'
  const paid = checkout.status === 'PAID'
  const brand = checkout.brand
  const paymentMethodLabel = checkout.payment_method === 'qris'
    ? 'QRIS'
    : checkout.payment_method === 'account' ? 'Transfer rekening' : 'Pilih saat checkout'

  return (
    <main className="bg-muted/30 flex min-h-svh items-center justify-center p-4 sm:p-6">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-xl border bg-background shadow-sm md:grid-cols-[minmax(250px,0.85fr)_minmax(0,1.15fr)]">
        <aside
          className="space-y-8 border-b p-6 sm:p-8 md:border-b-0 md:border-r"
          style={{ backgroundColor: `${brand.accent_color}12`, borderColor: `${brand.accent_color}35` }}
        >
          <div className="flex items-center gap-3">
            {brand.logo_url ? (
              <img src={brand.logo_url} alt="" className="size-12 rounded-lg border bg-white object-contain p-1" />
            ) : null}
            <h1 className="border-l-4 pl-3 text-xl font-semibold" style={{ borderColor: brand.accent_color }}>{brand.merchant_name}</h1>
          </div>
          <section className="space-y-4">
            <h2 className="text-lg font-semibold">Ringkasan pembayaran</h2>
            <dl className="space-y-3 text-sm">
              <div><dt className="text-muted-foreground">Invoice</dt><dd className="break-all font-medium">{checkout.invoice_id}</dd></div>
              {checkout.description ? <div><dt className="text-muted-foreground">Keterangan</dt><dd>{checkout.description}</dd></div> : null}
              <div><dt className="text-muted-foreground">Metode pembayaran</dt><dd className="font-medium">{paymentMethodLabel}</dd></div>
              <div><dt className="text-muted-foreground">Dibuat</dt><dd>{formatDate(checkout.created_at)}</dd></div>
              <div><dt className="text-muted-foreground">Batas pembayaran</dt><dd>{formatDate(checkout.expires_at)}</dd></div>
              {checkout.payment_method && (checkout.unique_code ?? 0) > 0 ? (
                <>
                  <div>
                    <dt className="text-muted-foreground">Nominal dasar</dt>
                    <dd>{money(checkout.base_amount ?? checkout.amount - (checkout.unique_code ?? 0))}</dd>
                  </div>
                  <div>
                    <dt className="text-muted-foreground">Kode unik</dt>
                    <dd>+{money(checkout.unique_code ?? 0)}</dd>
                  </div>
                </>
              ) : null}
              <div className="flex items-center justify-between gap-3 border-t pt-3" style={{ borderColor: `${brand.accent_color}35` }}>
                <dt className="font-medium">
                  {!checkout.payment_method
                    ? checkout.fixed_amount ? 'Nominal tetap' : 'Nominal dasar'
                    : 'Total'}
                </dt>
                <dd className="text-lg font-semibold">{money(checkout.amount)}</dd>
              </div>
            </dl>
            {!checkout.payment_method && !checkout.fixed_amount && checkout.status === 'PENDING' ? (
              <p className="text-muted-foreground text-xs">
                Metode QRIS maupun transfer rekening menambahkan kode unik 1–999 ke total pembayaran.
              </p>
            ) : null}
            <Badge
              variant={paid ? 'default' : expired ? 'destructive' : 'outline'}
              style={!paid && !expired ? { borderColor: brand.accent_color, color: readableAccentColor(brand.accent_color) } : undefined}
            >
              {paid ? 'LUNAS' : expired ? 'KEDALUWARSA' : 'MENUNGGU PEMBAYARAN'}
            </Badge>
          </section>
        </aside>

        <section className="space-y-5 p-5 sm:p-8">
          {error ? <p role="status" className="text-destructive text-sm">{error}</p> : null}
          <div>
            <h2 className="text-lg font-semibold">
              {!checkout.payment_method
                ? 'Pilih metode pembayaran'
                : checkout.payment_method === 'qris' ? 'Instruksi pembayaran QRIS' : 'Instruksi transfer rekening'}
            </h2>
            <p className="text-muted-foreground mt-1 text-sm">Pastikan nominal dan informasi penerima sudah benar sebelum membayar.</p>
          </div>

          {checkout.status === 'PENDING' && !checkout.payment_method ? (
            <div className="space-y-3">
              {checkout.available_methods?.includes('qris') ? (
                <Button
                  type="button"
                  variant="outline"
                  className="h-auto w-full justify-start gap-3 p-4 text-left"
                  onClick={() => selectMethod('qris')}
                  disabled={Boolean(selectingMethod)}
                >
                  {selectingMethod === 'qris'
                    ? <IconLoader2 className="size-5 animate-spin" />
                    : <IconQrcode className="size-5" />}
                  <span>
                    <span className="block font-medium">QRIS</span>
                    <span className="text-muted-foreground block text-xs">Bayar dengan aplikasi pembayaran yang mendukung QRIS.</span>
                  </span>
                </Button>
              ) : null}
              {checkout.available_methods?.includes('account') ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Transfer ke rekening</p>
                  {(checkout.account_options ?? []).map(account => (
                    <Button
                      key={account.id}
                      type="button"
                      variant="outline"
                      className="h-auto w-full justify-start gap-3 p-4 text-left"
                      onClick={() => selectMethod('account', account.id)}
                      disabled={Boolean(selectingMethod)}
                    >
                      {selectingMethod === account.id
                        ? <IconLoader2 className="size-5 animate-spin" />
                        : <IconBuildingBank className="size-5" />}
                      <span>
                        <span className="block font-medium">{account.name}</span>
                        <span className="text-muted-foreground block text-xs">
                          {[account.bank, account.account_number_masked].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                    </Button>
                  ))}
                </div>
              ) : null}
              {!checkout.available_methods?.length ? (
                <p role="alert" className="text-destructive rounded-lg border p-4 text-sm">
                  Tidak ada metode pembayaran aktif untuk tagihan ini. Hubungi merchant.
                </p>
              ) : null}
            </div>
          ) : null}

          {checkout.status === 'PENDING' && checkout.payment_method === 'qris' && checkout.qr_data_url ? (
            <div className="space-y-2 text-center">
              <p className="text-sm font-medium">Pindai QRIS untuk membayar</p>
              <img
                src={checkout.qr_data_url}
                alt={`QRIS pembayaran invoice ${checkout.invoice_id}`}
                className="mx-auto size-64 rounded-lg border bg-white p-2"
                width={256}
                height={256}
                style={{ borderColor: `${brand.accent_color}60` }}
              />
            </div>
          ) : null}
          {checkout.status === 'PENDING' && checkout.payment_method === 'qris' && !checkout.qr_data_url ? (
            <p role="alert" className="text-destructive rounded-lg border p-4 text-sm">
              Gambar QRIS tidak tersedia. Hubungi aplikasi asal untuk bantuan.
            </p>
          ) : null}

          {checkout.status === 'PENDING' && checkout.payment_method === 'account' ? (
            <div className="space-y-3 rounded-lg border p-4" style={{ borderColor: `${brand.accent_color}60` }}>
              <div className="flex items-center gap-2 text-sm font-medium">
                <IconBuildingBank className="size-5" style={{ color: brand.accent_color }} />
                Instruksi transfer
              </div>
              <div className="space-y-1 text-sm">
                <p className="font-semibold">{checkout.account_name}</p>
                <p className="text-muted-foreground">{checkout.account_bank || 'Bank tidak dicantumkan'}</p>
                <div className="flex items-center gap-2">
                  <code className="min-w-0 flex-1 break-all text-base">
                    {checkout.account_number || 'Nomor rekening tidak tersedia'}
                  </code>
                  <Button
                    type="button"
                    size="icon"
                    variant="outline"
                    aria-label="Salin nomor rekening"
                    onClick={copyAccountNumber}
                    disabled={!checkout.account_number}
                  >
                    <IconCopy className="size-4" />
                  </Button>
                </div>
                {copyError ? <p role="alert" className="text-destructive text-xs">{copyError}</p> : null}
              </div>
            </div>
          ) : null}

          {paid ? (
            <div role="status" className="space-y-2 rounded-lg border border-primary/30 bg-primary/5 p-4 text-sm">
              <p className="flex items-center gap-2 font-medium"><IconCheck className="size-4" /> Pembayaran telah dikonfirmasi.</p>
              {checkout.return_url ? <p className="text-muted-foreground">Mengalihkan Anda kembali ke aplikasi…</p> : null}
            </div>
          ) : null}

          {expired ? (
            <p role="status" className="rounded-lg border p-4 text-sm">
              Waktu pembayaran telah berakhir. Kembali ke aplikasi untuk membuat pembayaran baru.
            </p>
          ) : null}

          {checkout.status === 'PENDING' ? (
            <div className="space-y-1 rounded-lg border p-4 text-sm" style={{ borderColor: `${brand.accent_color}35` }}>
              <p className="font-medium">Perlindungan pembayaran</p>
              <p className="text-muted-foreground">Periksa nama merchant dan nominal sebelum menyelesaikan pembayaran. Status akan diperbarui otomatis setelah pembayaran dikonfirmasi.</p>
            </div>
          ) : null}

          {paid && checkout.return_url ? (
            <Button asChild className="w-full" style={{ backgroundColor: brand.accent_color, color: readableTextColor(brand.accent_color) }}>
              <a href={appReturnUrl(checkout) || checkout.return_url}>Kembali ke aplikasi</a>
            </Button>
          ) : null}
        </section>
      </div>
    </main>
  )
}
