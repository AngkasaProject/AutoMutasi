import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import { useState } from 'react'
import { api, type Account, type ListenerEvent, type ListenerInfo, type Mutation } from '@/lib/api'
import { useQuery } from '@/hooks/use-query'

const money = (value: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value || 0)

const formatTime = (value: string | null) =>
  value ? new Date(value).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'

const listenerStage: Record<string, string> = {
  notification_received: 'Notifikasi diterima perangkat',
  parser_rejected: 'Notifikasi tidak dikenali parser',
  delivery_queued: 'Masuk antrean kirim',
  delivery_succeeded: 'Server menerima mutasi',
  delivery_unmatched: 'Terkirim, pesanan tidak cocok',
  delivery_failed: 'Pengiriman gagal'
}

export function MutationsView() {
  const [accountFilter, setAccountFilter] = useState('all')
  const mutationsQuery = useQuery<{ data: Mutation[] }>(
    () => api.mutations(50, accountFilter === 'all' ? undefined : accountFilter),
    [accountFilter],
    10000
  )
  const listenerQuery = useQuery<ListenerInfo>(() => api.listenerInfo(), [], 30000)
  const accountsQuery = useQuery<Account[]>(() => api.accounts(), [], 30000)
  const listenerEventsQuery = useQuery<{ data: ListenerEvent[] }>(() => api.listenerEvents(100), [], 5000)
  const mutations = mutationsQuery.data?.data ?? []
  const listenerEvents = listenerEventsQuery.data?.data ?? []
  const listener = listenerQuery.data
  const accounts = accountsQuery.data ?? []

  return (
    <div className="flex flex-col gap-4 py-4 md:py-6 px-4 lg:px-6">
      <Card>
        <CardHeader>
          <CardTitle>Endpoint listener</CardTitle>
          <CardDescription>
            URL ini untuk Android listener native. Key dikirim sebagai Bearer token.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-center gap-3">
            <Badge variant={listener?.configured ? 'default' : 'outline'}>
              {listener?.configured ? 'Key server siap' : 'Key belum dikonfigurasi'}
            </Badge>
            <code className="bg-muted rounded px-2 py-1 text-xs">
              {listener?.endpoint ?? '/api/listener/sandbox/mutations'}
            </code>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (!listener?.endpoint) return
                navigator.clipboard.writeText(new URL(listener.endpoint, window.location.origin).toString())
              }}
            >
              Salin URL
            </Button>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Log aplikasi mobile</CardTitle>
          <CardDescription>
            Tahap pembacaan notifikasi dan hasil pengiriman listener Android. Log otomatis diperbarui tiap 5 detik.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Waktu</TableHead>
                  <TableHead>Perangkat</TableHead>
                  <TableHead>Sumber</TableHead>
                  <TableHead>Nominal</TableHead>
                  <TableHead>Tahap / hasil</TableHead>
                  <TableHead>Detail</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {listenerEvents.length === 0 ? (
                  <TableRow><TableCell colSpan={6} className="py-8 text-center text-sm text-muted-foreground">
                    Belum ada log mobile. Log muncul setelah aplikasi diperbarui dan berhasil tersambung ke server.
                  </TableCell></TableRow>
                ) : listenerEvents.map(event => (
                  <TableRow key={event.id}>
                    <TableCell className="text-xs">{formatTime(event.created_at)}</TableCell>
                    <TableCell><code className="text-xs">{event.device_id.slice(0, 8)}</code></TableCell>
                    <TableCell>{event.source ?? '—'}</TableCell>
                    <TableCell>{event.amount ? money(event.amount) : '—'}</TableCell>
                    <TableCell><Badge variant={event.stage === 'delivery_failed' || event.stage === 'parser_rejected' ? 'destructive' : 'secondary'}>
                      {listenerStage[event.stage] ?? event.stage}
                    </Badge></TableCell>
                    <TableCell className="max-w-48 truncate text-xs">{event.detail ?? event.reference ?? '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Mutasi masuk</CardTitle>
          <CardDescription>
            Mutasi kredit dari notifikasi Android. Pencocokan memakai nominal akhir dan tepat satu order pending.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="mb-3 flex items-center gap-2">
            <span className="text-muted-foreground text-xs">Rekening</span>
            <Select value={accountFilter} onValueChange={setAccountFilter}>
              <SelectTrigger className="h-8 w-[220px]">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Semua rekening</SelectItem>
                {accounts.map(a => (
                  <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Sumber</TableHead>
                  <TableHead>Rekening</TableHead>
                  <TableHead>Referensi</TableHead>
                  <TableHead>Nominal</TableHead>
                  <TableHead>Waktu</TableHead>
                  <TableHead>Hasil pencocokan</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {mutations.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={6} className="text-muted-foreground py-8 text-center text-sm">
                      Belum ada mutasi masuk.
                    </TableCell>
                  </TableRow>
                ) : (
                  mutations.map(m => (
                    <TableRow key={m.reference}>
                      <TableCell><Badge variant="secondary">{m.source}</Badge></TableCell>
                      <TableCell className="text-xs">{m.account_name ?? '—'}</TableCell>
                      <TableCell><code className="text-xs">{m.reference}</code></TableCell>
                      <TableCell className="font-medium">{money(m.amount)}</TableCell>
                      <TableCell className="text-xs">{formatTime(m.received_at)}</TableCell>
                      <TableCell>
                        <Badge variant={m.matched_order_id ? 'default' : 'outline'}>
                          {m.matched_order_id ? 'Cocok' : 'Perlu pemeriksaan'}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
