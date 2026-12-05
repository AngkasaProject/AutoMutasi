import { useState } from 'react'
import { toast } from 'sonner'
import { IconPlus, IconTrash, IconBuildingBank, IconPencil } from '@tabler/icons-react'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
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
  const [accountNumber, setAccountNumber] = useState('')
  const [editingAccount, setEditingAccount] = useState<Account | null>(null)
  const [editingNumber, setEditingNumber] = useState('')
  const [savingNumber, setSavingNumber] = useState(false)

  const accounts = accountsQuery.data ?? []

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await api.createAccount({
        name,
        bank: bank || undefined,
        account_number: accountNumber
      })
      toast.success('Rekening ditambahkan.')
      setName('')
      setBank('')
      setAccountNumber('')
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

  const handleUpdateNumber = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!editingAccount) return
    setSavingNumber(true)
    try {
      await api.updateAccount(editingAccount.id, { account_number: editingNumber })
      toast.success('Nomor rekening diperbarui.')
      setEditingAccount(null)
      accountsQuery.refresh()
    } catch (error) {
      toast.error(`Gagal memperbarui nomor rekening: ${(error as Error).message}`)
    } finally {
      setSavingNumber(false)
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
            Nomor rekening lengkap digunakan untuk instruksi transfer; listener Android tetap hanya menerima
            nomor tersamar. Mutasi masuk dicatat per rekening.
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
            <div className="min-w-[180px] flex-1 space-y-1">
              <Label htmlFor="accountNumber">Nomor rekening lengkap</Label>
              <Input id="accountNumber" value={accountNumber} onChange={e => setAccountNumber(e.target.value)} required maxLength={40} placeholder="1234567890" />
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
                      Belum ada rekening. Tambahkan rekening tujuan transfer.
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
                        <div className="flex items-center justify-end gap-1">
                          <Popover
                            open={editingAccount?.id === account.id}
                            onOpenChange={open => {
                              if (open) {
                                setEditingAccount(account)
                                setEditingNumber(account.account_number ?? '')
                              } else if (editingAccount?.id === account.id) {
                                setEditingAccount(null)
                              }
                            }}
                          >
                            <PopoverTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="size-8"
                                aria-label={`Edit rekening ${account.name}`}
                              >
                                <IconPencil className="size-4" />
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent align="end" side="left" className="w-80">
                              <form onSubmit={handleUpdateNumber} className="space-y-4">
                                <div className="space-y-1">
                                  <h3 className="text-sm font-medium">Pengaturan rekening</h3>
                                  <p className="text-muted-foreground text-xs">
                                    {account.name} · {account.bank ?? 'Bank tidak ditentukan'}
                                  </p>
                                </div>
                                <div className="space-y-2">
                                  <Label htmlFor={`editAccountNumber-${account.id}`}>Nomor rekening</Label>
                                  <Input
                                    id={`editAccountNumber-${account.id}`}
                                    value={editingNumber}
                                    onChange={e => setEditingNumber(e.target.value)}
                                    required
                                    maxLength={40}
                                  />
                                </div>
                                <div className="flex items-center justify-between gap-3 text-sm">
                                  <span>Rekening aktif</span>
                                  <div className="flex items-center gap-2">
                                    <span className="text-muted-foreground text-xs">
                                      {account.active ? 'Aktif' : 'Nonaktif'}
                                    </span>
                                    <button
                                      type="button"
                                      role="switch"
                                      aria-checked={account.active}
                                      aria-label={`Status rekening ${account.name}`}
                                      onClick={() => void handleToggle(account)}
                                      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 ${
                                        account.active ? 'bg-primary' : 'bg-muted'
                                      }`}
                                    >
                                      <span
                                        className={`pointer-events-none block size-5 rounded-full bg-background shadow-sm transition-transform ${
                                          account.active ? 'translate-x-5' : 'translate-x-0.5'
                                        }`}
                                      />
                                    </button>
                                  </div>
                                </div>
                                <div className="flex justify-end">
                                  <Button type="submit" size="sm" disabled={savingNumber}>
                                    {savingNumber ? 'Menyimpan…' : 'Simpan'}
                                  </Button>
                                </div>
                              </form>
                            </PopoverContent>
                          </Popover>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-8"
                            aria-label={`Hapus rekening ${account.name}`}
                            onClick={() => handleDelete(account)}
                          >
                            <IconTrash className="size-4" />
                          </Button>
                        </div>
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
