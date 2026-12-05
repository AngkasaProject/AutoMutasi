import { useState } from 'react'
import { toast } from 'sonner'
import { IconDownload, IconCopy, IconLoader2 } from '@tabler/icons-react'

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
import { api, type CreatedOrder, type Order, type QrisProfile } from '@/lib/api'
import { useQuery } from '@/hooks/use-query'

const money = (value: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value || 0)

const formatDate = (value: string) =>
  new Date(value).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export function TransactionsView() {
  const profilesQuery = useQuery<QrisProfile[]>(() => api.qrisProfiles(), [], 15000)
  const ordersQuery = useQuery<{ data: Order[] }>(() => api.orders(20), [], 10000)
  const refresh = ordersQuery.refresh
  const [invoiceId, setInvoiceId] = useState('')
  const [amount, setAmount] = useState('')
  const [uniqueCodeMode, setUniqueCodeMode] = useState<'auto' | 'custom'>('auto')
  const [customCode, setCustomCode] = useState('')
  const [selectedProfile, setSelectedProfile] = useState('')
  const [order, setOrder] = useState<CreatedOrder | null>(null)
  const [loading, setLoading] = useState(false)

  const activeProfiles = (profilesQuery.data ?? []).filter(p => p.active)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    try {
      const body: Record<string, unknown> = {
        invoice_id: invoiceId,
        amount: Number(amount)
      }
      if (uniqueCodeMode === 'custom') body.unique_code = Number(customCode)
      if (selectedProfile) body.qris_id = selectedProfile
      const result = await api.createOrder(body)
      setOrder(result)
      toast.success('QRIS dinamis berhasil dibuat.')
      refresh()
    } catch (error) {
      toast.error(`Transaksi gagal dibuat: ${(error as Error).message}`)
    } finally {
      setLoading(false)
    }
  }

  const copyImage = async () => {
    if (!order) return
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

  return (
    <div className="flex flex-col gap-4 py-4 md:py-6 px-4 lg:px-6">
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Buat QRIS dinamis</CardTitle>
            <CardDescription>
              Nominal dasar ditambah kode unik 1–999 secara acak. Pilih kode custom bila perlu.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4">
              {activeProfiles.length > 1 ? (
                <div className="space-y-2">
                  <Label>Profil QRIS aktif</Label>
                  <Select value={selectedProfile} onValueChange={setSelectedProfile}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Pilih QRIS aktif" />
                    </SelectTrigger>
                    <SelectContent>
                      {activeProfiles.map(p => (
                        <SelectItem key={p.qris_id} value={p.qris_id}>
                          {p.name} · ID {p.qris_id}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : activeProfiles.length === 1 ? (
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
                <Label htmlFor="amount">Nominal dasar (Rupiah)</Label>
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
              <div className="space-y-2">
                <Label>Kode unik</Label>
                <Select value={uniqueCodeMode} onValueChange={v => setUniqueCodeMode(v as 'auto' | 'custom')}>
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
              <Button type="submit" disabled={loading}>
                {loading ? <IconLoader2 className="size-4 animate-spin" /> : null}
                Buat QRIS
              </Button>
            </form>
          </CardContent>
        </Card>

        {order ? (
          <Card>
            <CardHeader>
              <CardTitle>QRIS berhasil dibuat</CardTitle>
              <CardDescription>{order.invoice_id}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <img src={order.qr_data_url} alt={`QR pembayaran ${order.invoice_id}`} className="mx-auto rounded-lg border" width={256} height={256} />
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div>
                  <p className="text-muted-foreground text-xs">Nama QR</p>
                  <p className="font-medium">{order.qris_name}</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">ID QR</p>
                  <p><code className="text-xs">{order.qris_id}</code></p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">Nominal dasar</p>
                  <p className="font-medium">{money(order.base_amount)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">Kode unik</p>
                  <p className="font-medium">+{order.unique_code}</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">Total dibayar</p>
                  <p className="font-semibold">{money(order.amount)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">Status</p>
                  <Badge variant="outline">Menunggu</Badge>
                </div>
                <div>
                  <p className="text-muted-foreground text-xs">Berlaku sampai</p>
                  <p className="text-xs">{formatDate(order.expires_at)}</p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={copyImage}>
                  <IconCopy className="size-4" /> Salin gambar
                </Button>
                <Button asChild variant="default" size="sm">
                  <a href={order.qr_data_url} download={`QR-${order.invoice_id.replace(/[^\w.-]/g, '_')}.png`}>
                    <IconDownload className="size-4" /> Unduh QR
                  </a>
                </Button>
              </div>
              <p className="text-muted-foreground text-xs">
                QR pembayaran ini memiliki nominal tetap. Pastikan pelanggan membayar sebelum masa berlaku berakhir.
              </p>
            </CardContent>
          </Card>
        ) : null}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Transaksi terbaru</CardTitle>
          <CardDescription>Status diperbarui otomatis setiap 10 detik.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="p-2 text-left font-medium">Invoice</th>
                  <th className="p-2 text-left font-medium">Nominal</th>
                  <th className="p-2 text-left font-medium">Status</th>
                  <th className="p-2 text-left font-medium">Sumber</th>
                  <th className="p-2 text-left font-medium">Kedaluwarsa</th>
                </tr>
              </thead>
              <tbody>
                {(ordersQuery.data?.data ?? []).length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-muted-foreground p-6 text-center">Belum ada transaksi.</td>
                  </tr>
                ) : (
                  (ordersQuery.data?.data ?? []).map(o => (
                    <tr key={o.invoice_id} className="border-b last:border-0">
                      <td className="p-2 font-medium">{o.invoice_id}</td>
                      <td className="p-2">{money(o.amount)}</td>
                      <td className="p-2"><Badge variant={o.status === 'PAID' ? 'default' : 'outline'}>{o.status}</Badge></td>
                      <td className="text-muted-foreground p-2 text-xs">{o.payment_source ?? '—'}</td>
                      <td className="text-muted-foreground p-2 text-xs">{formatDate(o.expires_at)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
