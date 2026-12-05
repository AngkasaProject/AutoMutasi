import { useState } from 'react'
import { toast } from 'sonner'
import { IconPlus, IconTrash, IconBuildingBank } from '@tabler/icons-react'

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
import { api, type Account } from '@/lib/api'
import { useQuery } from '@/hooks/use-query'

export function AccountsView() {
  const accountsQuery = useQuery<Account[]>(() => api.accounts(), [], 30000)
  const [name, setName] = useState('')
  const [bank, setBank] = useState('')
  const [masked, setMasked] = useState('')

  const accounts = accountsQuery.data ?? []

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await api.createAccount({ name, bank: bank || undefined, account_number_masked: masked || undefined })
      toast.success('Rekening ditambahkan.')
      setName('')
      setBank('')
      setMasked('')
      accountsQuery.refresh()
    } catch (error) {
      toast.error(`Gagal menambah rekening: ${(error as Error).message}`)
    }
  }

  const handleToggle = async (account: Account) => {
    try {
      await api.updateAccount(account.id, { active: !account.active })
      accountsQuery.refresh()
    } catch (error) {
      toast.error(`Gagal mengubah rekening: ${(error as Error).message}`)
    }
  }

  const handleDelete = async (account: Account) => {
    if (!window.confirm(`Hapus rekening ${account.name}?`)) return
    try {
      await api.deleteAccount(account.id)
      toast.success('Rekening dihapus.')
      accountsQuery.refresh()
    } catch (error) {
      toast.error(`Gagal menghapus: ${(error as Error).message}`)
    }
  }

  return (
    <div className="flex flex-col gap-4 py-4 md:py-6 px-4 lg:px-6">
      <Card>
        <CardHeader>
          <CardTitle>Rekening bank</CardTitle>
          <CardDescription>
            Mutasi masuk dari notifikasi Android dicatat per rekening. Rekening aktif pertama dipakai bila
            listener tidak mengirim <code>account_id</code>.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="mb-4 flex flex-wrap items-end gap-3">
            <div className="min-w-[180px] flex-1 space-y-1">
              <Label htmlFor="accountName">Nama rekening</Label>
              <Input id="accountName" value={name} onChange={e => setName(e.target.value)} required minLength={2} maxLength={80} placeholder="BCA Operasional" />
            </div>
            <div className="min-w-[140px] flex-1 space-y-1">
              <Label htmlFor="accountBank">Bank</Label>
              <Input id="accountBank" value={bank} onChange={e => setBank(e.target.value)} maxLength={60} placeholder="BCA" />
            </div>
            <div className="min-w-[140px] flex-1 space-y-1">
              <Label htmlFor="accountMasked">Nomor (tersamar)</Label>
              <Input id="accountMasked" value={masked} onChange={e => setMasked(e.target.value)} maxLength={40} placeholder="****1234" />
            </div>
            <Button type="submit"><IconPlus className="size-4" /> Tambah</Button>
          </form>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nama</TableHead>
                  <TableHead>Bank</TableHead>
                  <TableHead>Nomor</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {accounts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-muted-foreground py-8 text-center text-sm">
                      <IconBuildingBank className="mx-auto mb-2 size-5" />
                      Belum ada rekening. Tambahkan rekening tujuan QRIS Anda.
                    </TableCell>
                  </TableRow>
                ) : (
                  accounts.map(account => (
                    <TableRow key={account.id}>
                      <TableCell className="font-medium">{account.name}</TableCell>
                      <TableCell>{account.bank ?? '—'}</TableCell>
                      <TableCell><code className="text-xs">{account.account_number_masked ?? '—'}</code></TableCell>
                      <TableCell>
                        <Badge variant={account.active ? 'default' : 'outline'}>
                          {account.active ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="outline" size="sm" onClick={() => handleToggle(account)}>
                          {account.active ? 'Nonaktifkan' : 'Aktifkan'}
                        </Button>
                        <Button variant="ghost" size="icon" className="ml-1 size-8" onClick={() => handleDelete(account)}>
                          <IconTrash className="size-4" />
                        </Button>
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
