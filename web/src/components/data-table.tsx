import { useState } from 'react'
import { toast } from 'sonner'
import { IconCheck } from '@tabler/icons-react'

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { type Order, api } from '@/lib/api'

const money = (value: number) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(value || 0)

const formatDate = (value: string) =>
  new Date(value).toLocaleString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })

export function DataTable({ orders: rows, onChanged }: { orders: Order[] | null; onChanged: () => void }) {
  const orders = rows ?? []
  const [pendingInvoice, setPendingInvoice] = useState<string | null>(null)
  const [confirming, setConfirming] = useState(false)

  const handleMarkPaid = async () => {
    if (!pendingInvoice) return
    setConfirming(true)
    try {
      await api.markPaid(pendingInvoice)
      toast.success('Transaksi dicatat lunas dengan konfirmasi admin manual.')
      setPendingInvoice(null)
      onChanged()
    } catch (error) {
      toast.error(`Konfirmasi pembayaran gagal: ${(error as Error).message}`)
    } finally {
      setConfirming(false)
    }
  }

  return (
    <>
      <div className="rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Invoice</TableHead>
              <TableHead>ID QRIS</TableHead>
              <TableHead>Nominal</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Sumber konfirmasi</TableHead>
              <TableHead>Kedaluwarsa</TableHead>
              <TableHead className="text-right">Aksi</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {orders.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-muted-foreground py-8 text-center text-sm">
                  Belum ada transaksi.
                </TableCell>
              </TableRow>
            ) : (
              orders.map((order: Order) => (
                <TableRow key={order.invoice_id}>
                  <TableCell className="font-medium">{order.invoice_id}</TableCell>
                  <TableCell>
                    <code className="text-xs">{order.qris_id ?? '—'}</code>
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col">
                      <span className="font-semibold">{money(order.amount)}</span>
                      {order.base_amount ? (
                        <span className="text-muted-foreground text-xs">
                          {money(order.base_amount)}
                          {order.unique_code ? ` + ${order.unique_code}` : ''}
                        </span>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={order.status === 'PAID' ? 'default' : order.status === 'EXPIRED' ? 'destructive' : 'outline'}>
                      {order.status === 'EXPIRED' ? 'KEDALUWARSA' : order.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-xs">
                    {order.payment_source === 'admin_manual'
                      ? 'Admin manual'
                      : order.payment_source ?? 'Belum lunas'}
                  </TableCell>
                  <TableCell className="text-xs">{formatDate(order.expires_at)}</TableCell>
                  <TableCell className="text-right">
                    {order.status === 'PENDING' ? (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPendingInvoice(order.invoice_id)}
                      >
                        Tandai lunas
                      </Button>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={!!pendingInvoice} onOpenChange={open => !open && setPendingInvoice(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Konfirmasi pembayaran manual</DialogTitle>
            <DialogDescription>
              Pastikan pembayaran untuk invoice <strong>{pendingInvoice}</strong> telah diterima.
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
    </>
  )
}
