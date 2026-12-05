import { useState } from 'react'
import { toast } from 'sonner'
import { IconBan, IconCopy, IconExternalLink, IconLoader2, IconLink } from '@tabler/icons-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, type PaymentLink as PaymentLinkItem } from '@/lib/api'
import { useQuery } from '@/hooks/use-query'

const money = (value: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value || 0)

const formatDate = (value: string) =>
  new Date(value).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

type CreatedLink = PaymentLinkItem & { checkout_url: string }

export function PaymentLinksView() {
  const linksQuery = useQuery<{ data: PaymentLinkItem[] }>(() => api.paymentLinks(), [], 15000)
  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [createdLink, setCreatedLink] = useState<CreatedLink | null>(null)

  const createLink = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      const link = await api.createPaymentLink(Number(amount), description.trim())
      setCreatedLink(link)
      setAmount('')
      setDescription('')
      linksQuery.refresh()
      toast.success('PaymentLink berhasil dibuat.')
    } catch (error) {
      toast.error(`PaymentLink gagal dibuat: ${(error as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      toast.success('URL PaymentLink disalin.')
    } catch (error) {
      toast.error(`Gagal menyalin PaymentLink: ${(error as Error).message}`)
    }
  }

  const rotateLink = async (item: PaymentLinkItem) => {
    if (!window.confirm(`Buat URL baru untuk ${item.invoice_id}? URL lama akan langsung dicabut.`)) return
    setBusyId(item.id)
    try {
      const link = await api.rotatePaymentLink(item.id)
      setCreatedLink({ ...item, checkout_url: link.checkout_url })
      linksQuery.refresh()
      await copyUrl(link.checkout_url)
    } catch (error) {
      toast.error(`URL baru gagal dibuat: ${(error as Error).message}`)
    } finally {
      setBusyId(null)
    }
  }

  const revokeLink = async (item: PaymentLinkItem) => {
    if (!window.confirm(`Batalkan PaymentLink ${item.invoice_id}? Jika order sudah dibuat, status pending akan ditutup.`)) return
    setBusyId(item.id)
    try {
      await api.revokePaymentLink(item.id)
      linksQuery.refresh()
      toast.success('PaymentLink berhasil dibatalkan.')
    } catch (error) {
      toast.error(`PaymentLink gagal dibatalkan: ${(error as Error).message}`)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="flex flex-col gap-4 px-4 py-4 md:py-6 lg:px-6">
      {linksQuery.error ? (
        <p role="alert" className="text-destructive text-sm">Gagal memuat PaymentLink: {linksQuery.error}</p>
      ) : null}
      <Card>
        <CardHeader>
          <CardTitle>Buat PaymentLink</CardTitle>
          <CardDescription>
            Buat tagihan nominal tetap yang dapat dibagikan satu kali. Pelanggan memilih QRIS atau rekening aktif saat membuka link.
            Masa berlaku mengikuti TTL order untuk environment aktif.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={createLink} className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
            <div className="space-y-2">
              <Label htmlFor="paymentLinkAmount">Nominal tetap (Rupiah)</Label>
              <Input
                id="paymentLinkAmount"
                type="number"
                min={1}
                step={1}
                required
                value={amount}
                onChange={event => setAmount(event.target.value)}
                placeholder="50000"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="paymentLinkDescription">Deskripsi (opsional)</Label>
              <Input
                id="paymentLinkDescription"
                maxLength={120}
                value={description}
                onChange={event => setDescription(event.target.value)}
                placeholder="Contoh: Pesanan #1024"
              />
            </div>
            <Button type="submit" disabled={busy}>
              {busy ? <IconLoader2 className="size-4 animate-spin" /> : <IconLink className="size-4" />}
              Buat link
            </Button>
          </form>
        </CardContent>
      </Card>

      {createdLink ? (
        <Card>
          <CardHeader>
            <CardTitle>PaymentLink siap dibagikan</CardTitle>
            <CardDescription>
              Invoice {createdLink.invoice_id} · {money(createdLink.amount)}
              {createdLink.description ? ` · ${createdLink.description}` : ''}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <code className="block break-all rounded-md border bg-muted/30 p-3 text-xs">{createdLink.checkout_url}</code>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" onClick={() => copyUrl(createdLink.checkout_url)}>
                <IconCopy className="size-4" /> Salin URL
              </Button>
              <Button asChild>
                <a href={createdLink.checkout_url} target="_blank" rel="noopener noreferrer">
                  <IconExternalLink className="size-4" /> Buka checkout
                </a>
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>PaymentLink terbaru</CardTitle>
          <CardDescription>Status diperbarui otomatis. URL tersimpan sebagai hash; jika URL tidak tersedia, terbitkan URL baru untuk mencabut URL sebelumnya.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="p-2 text-left font-medium">Invoice</th>
                  <th className="p-2 text-left font-medium">Nominal</th>
                  <th className="p-2 text-left font-medium">Status</th>
                  <th className="p-2 text-left font-medium">Berlaku sampai</th>
                  <th className="p-2 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {(linksQuery.data?.data ?? []).length === 0 ? (
                  <tr><td colSpan={5} className="text-muted-foreground p-6 text-center">Belum ada PaymentLink.</td></tr>
                ) : (linksQuery.data?.data ?? []).map(item => (
                  <tr key={item.id} className="border-b last:border-0">
                    <td className="p-2">
                      <p className="font-medium">{item.invoice_id}</p>
                      {item.description ? <p className="text-muted-foreground text-xs">{item.description}</p> : null}
                    </td>
                    <td className="p-2">{money(item.amount)}</td>
                    <td className="p-2">
                      <Badge variant={item.status === 'PAID' ? 'default' : item.status === 'PENDING' ? 'outline' : 'destructive'}>
                        {item.status}
                      </Badge>
                    </td>
                    <td className="text-muted-foreground p-2 text-xs">{formatDate(item.expires_at)}</td>
                    <td className="p-2 text-right">
                      {item.status === 'PENDING' ? (
                        <div className="flex justify-end gap-2">
                          <Button type="button" variant="outline" size="sm" onClick={() => rotateLink(item)} disabled={busyId !== null}>
                            {busyId === item.id ? <IconLoader2 className="size-4 animate-spin" /> : <IconCopy className="size-4" />}
                            <span className="sr-only sm:not-sr-only sm:ml-1">URL baru</span>
                          </Button>
                          <Button type="button" variant="outline" size="sm" onClick={() => revokeLink(item)} disabled={busyId !== null}>
                            <IconBan className="size-4" />
                            <span className="sr-only sm:not-sr-only sm:ml-1">Batalkan</span>
                          </Button>
                        </div>
                      ) : <span className="text-muted-foreground">—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
