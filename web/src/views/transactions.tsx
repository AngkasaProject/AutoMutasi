import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { IconBuildingBank, IconCheck, IconCopy, IconDownload, IconEye, IconLoader2 } from '@tabler/icons-react'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { api, type Account, type CheckoutReturnOrigin, type CreatedOrder, type Order, type OrderDetails, type PaymentMethod, type QrisProfile } from '@/lib/api'
import { useQuery } from '@/hooks/use-query'

const money = (value: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value || 0)

const formatDate = (value: string) =>
  new Date(value).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

type PaymentDetails = CreatedOrder | OrderDetails

export function TransactionsView() {
  const profilesQuery = useQuery<QrisProfile[]>(() => api.qrisProfiles(), [], 15000)
  const accountsQuery = useQuery<Account[]>(() => api.accounts(), [], 15000)
  const returnOriginsQuery = useQuery<CheckoutReturnOrigin[]>(() => api.checkoutReturnOrigins(), [], 15000)
  const ordersQuery = useQuery<{ data: Order[] }>(() => api.orders(20), [], 10000)
  const refresh = ordersQuery.refresh
  const [invoiceId, setInvoiceId] = useState('')
  const [amount, setAmount] = useState('')
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('qris')
  const [checkoutMode, setCheckoutMode] = useState<'embedded' | 'hosted'>('embedded')
  const [customerSelectsMethod, setCustomerSelectsMethod] = useState(true)
  const [returnUrl, setReturnUrl] = useState('')
  const [uniqueCodeMode, setUniqueCodeMode] = useState<'auto' | 'custom'>('auto')
  const [customCode, setCustomCode] = useState('')
  const [selectedProfile, setSelectedProfile] = useState('')
  const [selectedAccount, setSelectedAccount] = useState('')
  const [order, setOrder] = useState<PaymentDetails | null>(null)
  const [loading, setLoading] = useState(false)
  const [detailLoadingInvoice, setDetailLoadingInvoice] = useState<string | null>(null)
  const [pendingInvoice, setPendingInvoice] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)

  const activeProfiles = (profilesQuery.data ?? []).filter(profile => profile.active)
  const activeAccounts = (accountsQuery.data ?? []).filter(
    account => account.active && Boolean(account.account_number?.trim())
  )
  const pendingOrder = (ordersQuery.data?.data ?? []).find(item => item.invoice_id === pendingInvoice)

  useEffect(() => {
    if (!selectedAccount && activeAccounts.length === 1) setSelectedAccount(activeAccounts[0].id)
  }, [activeAccounts, selectedAccount])

  useEffect(() => {
    if (!order) return
    const latest = (ordersQuery.data?.data ?? []).find(item => item.invoice_id === order.invoice_id)
    if (!latest || (latest.status === order.status
      && latest.paid_at === order.paid_at
      && latest.payment_source === order.payment_source)) return
    setOrder(current => current?.invoice_id === latest.invoice_id
      ? { ...current, status: latest.status, paid_at: latest.paid_at, payment_source: latest.payment_source }
      : current)
  }, [ordersQuery.data, order])

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      const body: Record<string, unknown> = {
        checkout_mode: checkoutMode,
        invoice_id: invoiceId,
        amount: Number(amount)
      }
      if (checkoutMode !== 'hosted' || !customerSelectsMethod) body.payment_method = paymentMethod
      if (checkoutMode === 'hosted') body.return_url = returnUrl
      if ((checkoutMode !== 'hosted' || !customerSelectsMethod) && paymentMethod === 'account') {
        body.account_id = selectedAccount
      } else if (checkoutMode !== 'hosted' || !customerSelectsMethod) {
        if (uniqueCodeMode === 'custom') body.unique_code = Number(customCode)
        if (selectedProfile) body.qris_id = selectedProfile
      }
      const result = await api.createOrder(body)
      setOrder(result)
      toast.success(checkoutMode === 'hosted' && customerSelectsMethod
        ? 'Hosted checkout siap dibagikan.'
        : paymentMethod === 'account' ? 'Instruksi transfer berhasil dibuat.' : 'QRIS dinamis berhasil dibuat.')
      refresh()
    } catch (error) {
      toast.error(`Transaksi gagal dibuat: ${(error as Error).message}`)
    } finally {
      setLoading(false)
    }
  }

  const copyImage = async () => {
    if (!order?.qr_data_url) return
    try {
      if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined')
        throw new Error('Browser tidak mendukung salin gambar')
      const response = await fetch(order.qr_data_url)
      const blob = await response.blob()
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      toast.success('Gambar QR disalin.')
    } catch (error) {
      toast.error(`Gagal menyalin gambar QR: ${(error as Error).message}`)
    }
  }

  const showDetails = async (item: Order) => {
    setDetailLoadingInvoice(item.invoice_id)
    try {
      setOrder(await api.orderDetails(item.invoice_id))
    } catch (error) {
      toast.error(`Detail transaksi gagal dimuat: ${(error as Error).message}`)
    } finally {
      setDetailLoadingInvoice(null)
    }
  }

  const handleRotateCheckoutLink = async (item: Order) => {
    if (!window.confirm(`Terbitkan URL baru untuk ${item.invoice_id}? URL checkout lama akan langsung dicabut.`)) return
    try {
      const result = await api.rotateCheckoutLink(item.invoice_id)
      const details = await api.orderDetails(item.invoice_id)
      setOrder({ ...details, checkout_url: result.checkout_url })
      toast.success('Link checkout baru berhasil dibuat; link sebelumnya sudah dicabut.')
    } catch (error) {
      toast.error(`Link checkout gagal diterbitkan ulang: ${(error as Error).message}`)
    }
  }

  const copyCheckoutUrl = async () => {
    if (!order?.checkout_url) return
    try {
      await navigator.clipboard.writeText(order.checkout_url)
      toast.success('URL checkout disalin.')
    } catch (error) {
      toast.error(`Gagal menyalin URL checkout: ${(error as Error).message}`)
    }
  }

  const handleMarkPaid = async () => {
    if (!pendingInvoice) return
    setConfirming(true)
    try {
      await api.markPaid(pendingInvoice)
      setOrder(current => current?.invoice_id === pendingInvoice
        ? { ...current, status: 'PAID', payment_source: 'admin_manual', paid_at: new Date().toISOString() }
        : current)
      toast.success('Transaksi dicatat lunas dengan konfirmasi admin manual.')
      setPendingInvoice(null)
      refresh()
    } catch (error) {
      toast.error(`Konfirmasi pembayaran gagal: ${(error as Error).message}`)
    } finally {
      setConfirming(false)
    }
  }

  const isAccountOrder = order?.payment_method === 'account'
  const isMethodUndecided = order?.payment_method === null

  return (
    <div className="flex flex-col gap-4 py-4 md:py-6 px-4 lg:px-6">
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>
              {checkoutMode === 'hosted' && customerSelectsMethod
                ? 'Buat Hosted Payment'
                : paymentMethod === 'account' ? 'Buat transaksi rekening' : 'Buat QRIS dinamis'}
            </CardTitle>
            <CardDescription>
              {checkoutMode === 'hosted' && customerSelectsMethod
                ? 'Buat sesi checkout agar pelanggan memilih QRIS atau rekening setelah membuka halaman hosted.'
                : paymentMethod === 'account'
                  ? 'Buat instruksi transfer ke rekening aktif. Listener akan mencocokkan mutasi masuk.'
                  : 'Nominal dasar ditambah kode unik 1–999 secara acak. Pilih kode custom bila perlu.'}
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {checkoutMode !== 'hosted' || !customerSelectsMethod ? (
                <div className="space-y-2">
                  <Label>Metode pembayaran</Label>
                  <Select
                    value={paymentMethod}
                    onValueChange={value => setPaymentMethod(value === 'account' ? 'account' : 'qris')}
                  >
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="qris">QRIS</SelectItem>
                      <SelectItem value="account">Rekening</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
              <div className="space-y-2">
                <Label>Halaman pembayaran</Label>
                <Select
                  value={checkoutMode}
                  onValueChange={value => {
                    const mode = value === 'hosted' ? 'hosted' : 'embedded'
                    setCheckoutMode(mode)
                    if (mode === 'hosted') setCustomerSelectsMethod(true)
                  }}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="embedded">Langsung tampilkan instruksi di aplikasi</SelectItem>
                    <SelectItem value="hosted">Hosted payment page opsional</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {checkoutMode === 'hosted' ? (
                <div className="space-y-2">
                  <Label>Metode di checkout hosted</Label>
                  <Select
                    value={customerSelectsMethod ? 'customer' : 'fixed'}
                    onValueChange={value => setCustomerSelectsMethod(value === 'customer')}
                  >
                    <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="customer">Pelanggan memilih QRIS atau rekening</SelectItem>
                      <SelectItem value="fixed">Tetapkan metode sekarang</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              ) : null}
              {checkoutMode === 'hosted' ? (
                <div className="space-y-2">
                  <Label htmlFor="checkoutReturnUrl">URL kembali setelah lunas</Label>
                  <Input
                    id="checkoutReturnUrl"
                    type="url"
                    value={returnUrl}
                    onChange={event => setReturnUrl(event.target.value)}
                    placeholder="https://toko.example/pembayaran/selesai"
                    required
                  />
                  <p className="text-muted-foreground text-xs">
                    Origin URL harus sudah diizinkan pada menu API Key untuk environment aktif.
                    {returnOriginsQuery.data?.length
                      ? ` Origin tersedia: ${returnOriginsQuery.data.map(item => item.origin).join(', ')}.`
                      : ' Tambahkan origin pada menu API Key terlebih dahulu.'}
                  </p>
                  {returnOriginsQuery.error ? (
                    <p role="alert" className="text-destructive text-xs">
                      Gagal memuat origin allowlist: {returnOriginsQuery.error}
                    </p>
                  ) : null}
                </div>
              ) : null}
              {(checkoutMode !== 'hosted' || !customerSelectsMethod) && paymentMethod === 'account' ? (
                <div className="space-y-2">
                  <Label>Rekening tujuan</Label>
                  <Select value={selectedAccount} onValueChange={setSelectedAccount}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Pilih rekening aktif" />
                    </SelectTrigger>
                    <SelectContent>
                      {activeAccounts.map(account => (
                        <SelectItem key={account.id} value={account.id}>
                          {[account.name, account.bank].filter(Boolean).join(' · ')}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {activeAccounts.length === 0 ? (
                    <p className="text-muted-foreground text-xs">
                      Tambahkan rekening aktif dengan nomor lengkap pada menu Rekening.
                    </p>
                  ) : null}
                </div>
              ) : (checkoutMode !== 'hosted' || !customerSelectsMethod) && activeProfiles.length > 1 ? (
                <div className="space-y-2">
                  <Label>Profil QRIS aktif</Label>
                  <Select value={selectedProfile} onValueChange={setSelectedProfile}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Pilih QRIS aktif" />
                    </SelectTrigger>
                    <SelectContent>
                      {activeProfiles.map(profile => (
                        <SelectItem key={profile.qris_id} value={profile.qris_id}>
                          {profile.name} · ID {profile.qris_id}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : (checkoutMode !== 'hosted' || !customerSelectsMethod) && activeProfiles.length === 1 ? (
                <input type="hidden" value={activeProfiles[0].qris_id} />
              ) : null}
              <div className="space-y-2">
                <Label htmlFor="invoiceId">Invoice</Label>
                <Input
                  id="invoiceId"
                  value={invoiceId}
                  onChange={e => setInvoiceId(e.target.value)}
                  placeholder="INV-1001"
                  pattern="[\w.-]{1,80}"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="amount">Nominal (Rupiah)</Label>
                <Input
                  id="amount"
                  type="number"
                  value={amount}
                  onChange={e => setAmount(e.target.value)}
                  placeholder="50000"
                  min={1}
                  required
                />
              </div>
              {(checkoutMode !== 'hosted' || !customerSelectsMethod) && paymentMethod === 'qris' ? (
                <div className="space-y-2">
                  <Label>Kode unik</Label>
                  <Select value={uniqueCodeMode} onValueChange={value => setUniqueCodeMode(value === 'custom' ? 'custom' : 'auto')}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="auto">Otomatis (acak 1–999)</SelectItem>
                      <SelectItem value="custom">Custom</SelectItem>
                    </SelectContent>
                  </Select>
                  {uniqueCodeMode === 'custom' ? (
                    <Input
                      type="number"
                      value={customCode}
                      onChange={e => setCustomCode(e.target.value)}
                      placeholder="137"
                      min={1}
                      max={999}
                    />
                  ) : null}
                </div>
              ) : null}
              <Button
                type="submit"
                disabled={loading || ((checkoutMode !== 'hosted' || !customerSelectsMethod)
                  && paymentMethod === 'account' && !activeAccounts.length)}
              >
                {loading ? <IconLoader2 className="size-4 animate-spin" /> : null}
                {checkoutMode === 'hosted' && customerSelectsMethod
                  ? 'Buat Hosted Payment'
                  : checkoutMode === 'hosted'
                  ? 'Buat hosted checkout'
                  : paymentMethod === 'account' ? 'Buat transaksi' : 'Buat QRIS'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {order ? (
          <Card>
            <CardHeader>
              <CardTitle>
                {isMethodUndecided ? 'Hosted checkout siap' : isAccountOrder ? 'Instruksi transfer' : 'Detail pembayaran QRIS'}
              </CardTitle>
              <CardDescription>{order.invoice_id}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              {isMethodUndecided ? (
                <p className="text-muted-foreground rounded-lg border p-4 text-sm">
                  Pelanggan memilih QRIS atau rekening setelah membuka halaman hosted.
                </p>
              ) : isAccountOrder ? (
                <div className="bg-muted/30 flex items-start gap-3 rounded-lg border p-4">
                  <IconBuildingBank className="text-primary mt-0.5 size-5" />
                  <div className="min-w-0 space-y-1 text-sm">
                    <p className="font-semibold">{order.account_name}</p>
                    <p className="text-muted-foreground">{order.account_bank || 'Bank tidak dicantumkan'}</p>
                    <p className="font-mono font-medium break-all">{order.account_number || 'Nomor rekening tidak tersedia'}</p>
                  </div>
                </div>
              ) : order.qr_data_url ? (
                <img
                  src={order.qr_data_url}
                  alt={`QR pembayaran ${order.invoice_id}`}
                  className="mx-auto rounded-lg border"
                  width={256}
                  height={256}
                />
              ) : (
                <p className="text-muted-foreground rounded-lg border p-6 text-center text-sm">
                  Gambar QR belum tersedia.
                </p>
              )}
              {order.checkout_url ? (
                <div className="space-y-2 rounded-lg border p-3">
                  <p className="text-sm font-medium">Hosted payment page</p>
                  <code className="block break-all text-xs">{order.checkout_url}</code>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={copyCheckoutUrl}>
                      <IconCopy className="size-4" /> Salin URL
                    </Button>
                    <Button asChild size="sm">
                      <a href={order.checkout_url} target="_blank" rel="noopener noreferrer">Buka di tab baru</a>
                    </Button>
                  </div>
                </div>
              ) : null}
              <div className="grid grid-cols-2 gap-3 text-sm">
                {order.payment_method === 'qris' ? (
                  <>
                    <div>
                      <p className="text-muted-foreground text-xs">Nama QR</p>
                      <p className="font-medium">{order.qris_name}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground text-xs">ID QR</p>
                      <p><code className="text-xs">{order.qris_id}</code></p>
                    </div>
                  </>
                ) : null}
                <div>
                  <p className="text-muted-foreground text-xs">{isAccountOrder ? 'Nominal transfer' : 'Nominal dasar'}</p>
                  <p className="font-medium">{money(order.base_amount)}</p>
                </div>
                {order.payment_method === 'qris' ? (
                  <div>
                    <p className="text-muted-foreground text-xs">Kode unik</p>
                    <p className="font-medium">+{order.unique_code}</p>
                  </div>
                ) : null}
                <div>
                  <p className="text-muted-foreground text-xs">Total dibayar</p>
                  <p className="font-semibold">{money(order.amount)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">Status</p>
                  <Badge variant={order.status === 'PAID' ? 'default' : order.status === 'EXPIRED' ? 'destructive' : 'outline'}>
                    {order.status === 'PAID' ? 'Lunas' : order.status === 'EXPIRED' ? 'Kedaluwarsa' : 'Menunggu'}
                  </Badge>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">Berlaku sampai</p>
                  <p className="text-xs">{formatDate(order.expires_at)}</p>
                </div>
              </div>
              {order.payment_method === 'qris' ? (
                <div className="flex gap-2">
                  <Button variant="outline" size="sm" onClick={copyImage} disabled={!order.qr_data_url}>
                    <IconCopy className="size-4" /> Salin gambar
                  </Button>
                  {order.qr_data_url ? (
                    <Button asChild variant="default" size="sm">
                      <a href={order.qr_data_url} download={`QR-${order.invoice_id.replace(/[^\w.-]/g, '_')}.png`}>
                        <IconDownload className="size-4" /> Unduh QR
                      </a>
                    </Button>
                  ) : null}
                </div>
              ) : isAccountOrder ? (
                <p className="text-muted-foreground text-xs">
                  Pastikan transfer dilakukan ke rekening dan nominal yang tertera.
                </p>
              ) : null}
            </CardContent>
          </Card>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Transaksi terbaru</CardTitle>
          <CardDescription>Status diperbarui otomatis setiap 10 detik. Klik status menunggu untuk konfirmasi pembayaran manual.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="p-2 text-left font-medium">Invoice</th>
                  <th className="p-2 text-left font-medium">Metode</th>
                  <th className="p-2 text-left font-medium">Nominal</th>
                  <th className="p-2 text-left font-medium">Status</th>
                  <th className="p-2 text-left font-medium">Sumber</th>
                  <th className="p-2 text-left font-medium">Kedaluwarsa</th>
                  <th className="p-2 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {(ordersQuery.data?.data ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={7} className="text-muted-foreground p-6 text-center">Belum ada transaksi.</td>
                  </tr>
                ) : (
                  (ordersQuery.data?.data ?? []).map(item => (
                    <tr key={item.invoice_id} className="border-b last:border-0">
                      <td className="p-2 font-medium">{item.invoice_id}</td>
                      <td className="p-2">
                        {item.payment_method === 'account' ? 'Rekening' : item.payment_method === 'qris' ? 'QRIS' : 'Pilihan pelanggan'}
                      </td>
                      <td className="p-2">{money(item.amount)}</td>
                      <td className="p-2">
                        {item.status === 'PENDING' ? (
                          <Button
                            type="button"
                            variant="ghost"
                            className="h-auto p-0"
                            aria-label={`Konfirmasi pembayaran ${item.invoice_id}`}
                            onClick={() => setPendingInvoice(item.invoice_id)}
                          >
                            <Badge variant="outline">PENDING</Badge>
                          </Button>
                        ) : (
                          <Badge variant="default">PAID</Badge>
                        )}
                      </td>
                      <td className="text-muted-foreground p-2 text-xs">
                        {item.payment_source === 'admin_manual' ? 'Admin manual' : item.payment_source ?? '—'}
                      </td>
                      <td className="text-muted-foreground p-2 text-xs">{formatDate(item.expires_at)}</td>
                      <td className="p-2 text-right">
                        {item.hosted_checkout === 1 && item.status === 'PENDING' && Date.parse(item.expires_at) > Date.now() ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="mr-2"
                            onClick={() => handleRotateCheckoutLink(item)}
                          >
                            Link baru
                          </Button>
                        ) : null}
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={detailLoadingInvoice !== null}
                          onClick={() => showDetails(item)}
                        >
                          {detailLoadingInvoice === item.invoice_id
                            ? <IconLoader2 className="size-4 animate-spin" />
                            : <IconEye className="size-4" />}
                          <span className="sr-only sm:not-sr-only sm:ml-1">Detail</span>
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={Boolean(pendingInvoice)} onOpenChange={open => !open && setPendingInvoice(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Konfirmasi pembayaran manual</DialogTitle>
            <DialogDescription>
              Pastikan pembayaran {pendingOrder?.payment_method === 'account' ? 'rekening' : 'QRIS'} untuk invoice{' '}
              <strong>{pendingInvoice}</strong> benar-benar telah diterima sebesar{' '}
              <strong>{pendingOrder ? money(pendingOrder.amount) : 'nominal yang tercatat'}</strong>.
              Tindakan ini tercatat dalam audit dan mengirim event webhook.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPendingInvoice(null)}>
              Batal
            </Button>
            <Button onClick={handleMarkPaid} disabled={confirming}>
              <IconCheck className="size-4" />
              {confirming ? 'Memproses…' : 'Konfirmasi lunas'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
