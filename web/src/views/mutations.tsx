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
import { api, type Account, type ListenerInfo, type Mutation } from '@/lib/api'
import { useQuery } from '@/hooks/use-query'

const money = (value: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value || 0)

const formatTime = (value: string | null) =>
  value ? new Date(value).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'

export function MutationsView() {
  const [accountFilter, setAccountFilter] = useState('all')
  const mutationsQuery = useQuery<{ data: Mutation[] }>(
    () => api.mutations(50, accountFilter === 'all' ? undefined : accountFilter),
    [accountFilter],
    10000
  )
  const listenerQuery = useQuery<ListenerInfo>(() => api.listenerInfo(), [], 30000)
  const accountsQuery = useQuery<Account[]>(() => api.accounts(), [], 30000)
  const mutations = mutationsQuery.data?.data ?? []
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
