import { useState } from 'react'
import { toast } from 'sonner'
import { IconTrash, IconPlus } from '@tabler/icons-react'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { api, type Delivery, type Webhook } from '@/lib/api'
import { useQuery } from '@/hooks/use-query'

const formatDate = (value: string) =>
  value ? new Date(value).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'

export function WebhooksView() {
  const hooksQuery = useQuery<Webhook[]>(() => api.webhooks(), [], 15000)
  const deliveriesQuery = useQuery<{ data: Delivery[] }>(() => api.deliveries(50), [], 15000)
  const refresh = () => {
    hooksQuery.refresh()
    deliveriesQuery.refresh()
  }
  const [url, setUrl] = useState('')
  const [secret, setSecret] = useState('')

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await api.createWebhook(url, secret)
      toast.success('Webhook berhasil ditambahkan.')
      setUrl('')
      setSecret('')
      refresh()
    } catch (error) {
      toast.error(`Webhook gagal ditambahkan: ${(error as Error).message}`)
    }
  }

  const handleToggle = async (id: string, active: boolean) => {
    try {
      await api.toggleWebhook(id, active)
      refresh()
    } catch (error) {
      toast.error(`Perubahan gagal: ${(error as Error).message}`)
    }
  }

  const handleDelete = async (id: string) => {
    if (!window.confirm('Hapus endpoint webhook ini?')) return
    try {
      await api.deleteWebhook(id)
      toast.success('Webhook dihapus.')
      refresh()
    } catch (error) {
      toast.error(`Hapus gagal: ${(error as Error).message}`)
    }
  }

  const webhooks = hooksQuery.data ?? []
  const deliveries = deliveriesQuery.data?.data ?? []

  return (
    <div className="flex flex-col gap-4 py-4 md:py-6 px-4 lg:px-6">
      <Tabs defaultValue="outbound">
        <TabsList>
          <TabsTrigger value="outbound">Outbound Webhook</TabsTrigger>
          <TabsTrigger value="history">Delivery History</TabsTrigger>
        </TabsList>

        <TabsContent value="outbound" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Outbound Webhook</CardTitle>
              <CardDescription>Kirim notifikasi pembayaran ke aplikasi Anda.</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleAdd} autoComplete="off" className="mb-4 flex flex-wrap gap-3">
                <div className="flex-1 space-y-1">
                  <Label htmlFor="whUrl">URL HTTPS penerima</Label>
                  <Input
                    id="whUrl"
                    name="webhook-endpoint"
                    value={url}
                    onChange={e => setUrl(e.target.value)}
                    type="url"
                    autoComplete="off"
                    placeholder="https://app-anda.com/webhooks/payment"
                    required
                  />
                </div>
                <div className="flex-1 space-y-1">
                  <Label htmlFor="whSecret">Signing secret (min 16)</Label>
                  <Input
                    id="whSecret"
                    name="webhook-signing-secret"
                    value={secret}
                    onChange={e => setSecret(e.target.value)}
                    type="password"
                    autoComplete="new-password"
                    minLength={16}
                    required
                  />
                </div>
                <div className="flex items-end">
                  <Button type="submit"><IconPlus className="size-4" /> Tambah</Button>
                </div>
              </form>
              <div className="rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Endpoint</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Aksi</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {webhooks.length === 0 ? (
                      <TableRow><TableCell colSpan={3} className="text-muted-foreground py-6 text-center text-sm">Belum ada webhook.</TableCell></TableRow>
                    ) : (
                      webhooks.map(w => (
                        <TableRow key={w.id}>
                          <TableCell className="max-w-[200px] truncate text-xs">{w.url}</TableCell>
                          <TableCell><Badge variant={w.active ? 'default' : 'outline'}>{w.active ? 'Aktif' : 'Nonaktif'}</Badge></TableCell>
                          <TableCell className="text-right">
                            <Button variant="outline" size="sm" onClick={() => handleToggle(w.id, w.active)}>{w.active ? 'Nonaktifkan' : 'Aktifkan'}</Button>
                            <Button variant="ghost" size="icon" className="ml-1 size-8" onClick={() => handleDelete(w.id)}><IconTrash className="size-4" /></Button>
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="history" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle>Delivery History</CardTitle>
              <CardDescription>Hasil webhook invoice API yang lunas. `REJECTED_REDIRECT` berarti URL penerima mengalihkan request; gunakan URL final.</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="rounded-lg border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Event</TableHead>
                      <TableHead>Endpoint</TableHead>
                      <TableHead>Hasil</TableHead>
                      <TableHead>Waktu</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {deliveries.length === 0 ? (
                      <TableRow><TableCell colSpan={4} className="text-muted-foreground py-6 text-center text-sm">Belum ada pengiriman.</TableCell></TableRow>
                    ) : (
                      deliveries.map(d => (
                        <TableRow key={d.event_id + d.attempted_at}>
                          <TableCell><code className="text-xs">{d.event_id.slice(0, 12)}…</code></TableCell>
                          <TableCell className="max-w-[180px] truncate text-xs">{d.url}</TableCell>
                          <TableCell>
                            <Badge variant={d.status === 'DELIVERED' ? 'default' : 'outline'}>{d.status}</Badge>
                            {d.error_detail ? <p className="mt-1 text-xs text-muted-foreground">Tujuan: {d.error_detail}</p> : null}
                            {d.invoice_id ? <p className="mt-1 text-xs text-muted-foreground">Invoice: {d.invoice_id}</p> : null}
                          </TableCell>
                          <TableCell className="text-xs">{formatDate(d.attempted_at)}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}
