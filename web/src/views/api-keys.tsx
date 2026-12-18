import { useState } from 'react'
import { toast } from 'sonner'
import { IconPlus, IconTrash, IconCopy } from '@tabler/icons-react'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@/components/ui/table'
import { api, getEnvironment, type ApiKey, type CheckoutReturnOrigin, type ListenerKey } from '@/lib/api'
import { useQuery } from '@/hooks/use-query'

const formatDate = (value: string) =>
  value ? new Date(value).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'

export function ApiKeysView() {
  const apiKeysQuery = useQuery<ApiKey[]>(() => api.apiKeys(), [], 15000)
  const listenerKeysQuery = useQuery<ListenerKey[]>(() => api.listenerKeys(), [], 15000)
  const returnOriginsQuery = useQuery<CheckoutReturnOrigin[]>(() => api.checkoutReturnOrigins(), [], 15000)
  const refresh = () => {
    apiKeysQuery.refresh()
    listenerKeysQuery.refresh()
    returnOriginsQuery.refresh()
  }
  const [apiKeyName, setApiKeyName] = useState('')
  const [listenerKeyName, setListenerKeyName] = useState('')
  const [returnOrigin, setReturnOrigin] = useState('')
  const [pairingName, setPairingName] = useState('')
  const [newApiKey, setNewApiKey] = useState('')
  const [newListenerKey, setNewListenerKey] = useState('')
  const [pairing, setPairing] = useState<Awaited<ReturnType<typeof api.createListenerPairing>> | null>(null)
  const origin = window.location.origin
  const environment = getEnvironment()
  const apiEndpoint = `${origin}/api/v1`

  const handleCreateApiKey = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const result = await api.createApiKey(apiKeyName)
      setNewApiKey(result.key)
      setApiKeyName('')
      toast.success('API key berhasil dibuat.')
      refresh()
    } catch (error) {
      toast.error(`API key gagal dibuat: ${(error as Error).message}`)
    }
  }

  const handleDeleteApiKey = async (id: string) => {
    if (!window.confirm('Cabut API key ini?')) return
    try {
      await api.deleteApiKey(id)
      toast.success('API key dicabut.')
      refresh()
    } catch (error) {
      toast.error(`Cabut gagal: ${(error as Error).message}`)
    }
  }

  const handleCreateListenerKey = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const result = await api.createListenerKey(listenerKeyName)
      setNewListenerKey(result.key)
      setListenerKeyName('')
      toast.success('Listener key berhasil dibuat.')
      refresh()
    } catch (error) {
      toast.error(`Listener key gagal dibuat: ${(error as Error).message}`)
    }
  }

  const handleCreatePairing = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const result = await api.createListenerPairing(pairingName, origin)
      setPairing(result)
      setPairingName('')
      toast.success('QR pairing Android berhasil dibuat.')
    } catch (error) {
      toast.error(`QR pairing gagal dibuat: ${(error as Error).message}`)
    }
  }

  const handleDeleteListenerKey = async (id: string) => {
    if (!window.confirm('Cabut listener key ini?')) return
    try {
      await api.deleteListenerKey(id)
      toast.success('Listener key dicabut.')
      refresh()
    } catch (error) {
      toast.error(`Cabut gagal: ${(error as Error).message}`)
    }
  }

  const handleAddReturnOrigin = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      await api.createCheckoutReturnOrigin(returnOrigin)
      setReturnOrigin('')
      toast.success('Origin redirect berhasil diizinkan.')
      returnOriginsQuery.refresh()
    } catch (error) {
      toast.error(`Origin gagal ditambahkan: ${(error as Error).message}`)
    }
  }

  const handleDeleteReturnOrigin = async (id: string) => {
    if (!window.confirm('Hapus origin redirect ini? Order hosted baru tidak dapat kembali ke domain ini.')) return
    try {
      await api.deleteCheckoutReturnOrigin(id)
      toast.success('Origin redirect dihapus.')
      returnOriginsQuery.refresh()
    } catch (error) {
      toast.error(`Origin gagal dihapus: ${(error as Error).message}`)
    }
  }

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      toast.success('Disalin ke clipboard.')
    } catch (error) {
      toast.error(`Gagal menyalin: ${(error as Error).message}`)
    }
  }

  return (
    <div className="flex flex-col gap-4 py-4 md:py-6 px-4 lg:px-6">
      <Card>
        <CardHeader>
          <CardTitle>API Endpoint</CardTitle>
          <CardDescription>
            Base URL REST API untuk environment <strong>{environment}</strong>. Daftar route dan contoh request tersedia di API Docs.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="flex min-w-0 flex-1 overflow-hidden rounded-md border">
              <span className="bg-muted text-muted-foreground flex shrink-0 items-center px-3 text-xs font-medium">
                {environment === 'sandbox' ? 'Sandbox' : 'Production'}
              </span>
              <Input
                id="apiEndpoint"
                aria-label="REST API endpoint"
                readOnly
                value={apiEndpoint}
                className="min-w-0 rounded-none border-0 font-mono shadow-none focus-visible:ring-0"
              />
            </div>
            <Button type="button" variant="outline" className="shrink-0" onClick={() => void copy(apiEndpoint)}>
              <IconCopy className="size-4" /> Salin endpoint
            </Button>
          </div>
          <p className="text-muted-foreground text-xs">
            API Key yang dibuat pada environment ini digunakan dengan endpoint di atas.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Domain aplikasi untuk redirect hosted checkout</CardTitle>
          <CardDescription>
            Environment aktif: <strong>{environment}</strong>. Return URL order hanya boleh menuju salah satu origin yang diizinkan.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {returnOriginsQuery.error ? (
            <p role="alert" className="text-destructive mb-3 text-sm">
              Gagal memuat allowlist redirect: {returnOriginsQuery.error}
            </p>
          ) : null}
          <form onSubmit={handleAddReturnOrigin} className="mb-4 flex flex-wrap gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              <Label htmlFor="checkoutReturnOrigin">Origin aplikasi</Label>
              <Input
                id="checkoutReturnOrigin"
                type="url"
                value={returnOrigin}
                onChange={event => setReturnOrigin(event.target.value)}
                placeholder="https://toko.example"
                required
              />
            </div>
            <div className="flex items-end">
              <Button type="submit"><IconPlus className="size-4" /> Izinkan origin</Button>
            </div>
          </form>
          <p className="text-muted-foreground mb-3 text-xs">
            Masukkan origin saja tanpa path. Untuk production wajib HTTPS; HTTP hanya diizinkan untuk localhost pada sandbox.
          </p>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow><TableHead>Origin diizinkan</TableHead><TableHead className="text-right">Aksi</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {(returnOriginsQuery.data ?? []).length === 0 ? (
                  <TableRow><TableCell colSpan={2} className="text-muted-foreground py-6 text-center text-sm">Belum ada origin redirect.</TableCell></TableRow>
                ) : (
                  (returnOriginsQuery.data ?? []).map(item => (
                    <TableRow key={item.id}>
                      <TableCell><code className="break-all text-xs">{item.origin}</code></TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon" aria-label={`Hapus ${item.origin}`} onClick={() => handleDeleteReturnOrigin(item.id)}>
                          <IconTrash className="size-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
          <p className="mt-4 rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
            Simpan API Key REST hanya di backend aplikasi Anda. Jangan menaruh key di source code browser,
            aplikasi mobile pengguna, atau repositori publik.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>API Key</CardTitle>
          <CardDescription>Kelola key integrasi REST API pada lingkungan aktif.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreateApiKey} className="mb-4 flex gap-3">
            <div className="flex-1 space-y-1">
              <Label htmlFor="apiKeyName">Nama integrasi</Label>
              <Input id="apiKeyName" value={apiKeyName} onChange={e => setApiKeyName(e.target.value)} required minLength={2} maxLength={80} placeholder="Website toko" />
            </div>
            <div className="flex items-end">
              <Button type="submit"><IconPlus className="size-4" /> Buat key</Button>
            </div>
          </form>
          {newApiKey ? (
            <div className="mb-4 rounded-lg border bg-muted/30 p-3 text-sm">
              <p className="mb-1 font-medium">Salin API key sekarang. Key lengkap hanya ditampilkan sekali.</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 break-all text-xs">{newApiKey}</code>
                <Button variant="outline" size="sm" onClick={() => copy(newApiKey)}><IconCopy className="size-4" /></Button>
              </div>
            </div>
          ) : null}
          <div className="rounded-lg border">
            <Table>
              <TableHeader><TableRow><TableHead>Nama</TableHead><TableHead>Prefix</TableHead><TableHead>Terakhir digunakan</TableHead><TableHead className="text-right">Aksi</TableHead></TableRow></TableHeader>
              <TableBody>
                {(apiKeysQuery.data ?? []).length === 0 ? (
                  <TableRow><TableCell colSpan={4} className="text-muted-foreground py-6 text-center text-sm">Belum ada API key.</TableCell></TableRow>
                ) : (
                  (apiKeysQuery.data ?? []).map(k => (
                    <TableRow key={k.id}>
                      <TableCell className="font-medium">{k.name}</TableCell>
                      <TableCell><code className="text-xs">{k.prefix}…</code></TableCell>
                      <TableCell className="text-xs">{k.last_used_at ? formatDate(k.last_used_at) : 'Belum'}</TableCell>
                      <TableCell className="text-right"><Button variant="ghost" size="icon" className="size-8" onClick={() => handleDeleteApiKey(k.id)}><IconTrash className="size-4" /></Button></TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Listener API Key</CardTitle>
          <CardDescription>Kelola key perangkat Android pada environment aktif. Key dapat dibuat langsung atau lewat pairing QR.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreatePairing} className="mb-4 flex gap-3">
            <div className="flex-1 space-y-1">
              <Label htmlFor="pairingName">Nama perangkat Android</Label>
              <Input id="pairingName" value={pairingName} onChange={e => setPairingName(e.target.value)} required minLength={2} maxLength={80} placeholder="HP kasir" />
            </div>
            <div className="flex items-end">
              <Button type="submit"><IconPlus className="size-4" /> Buat QR pairing</Button>
            </div>
          </form>
          {pairing ? (
            <div className="mb-4 flex flex-col items-start gap-3 rounded-lg border bg-muted/30 p-4 sm:flex-row sm:items-center">
              <img src={pairing.qr_data_url} alt={`QR pairing perangkat ${pairing.name}`} className="size-48 rounded-md bg-white p-2" />
              <div className="space-y-1 text-sm">
                <p className="font-medium">Pindai dari aplikasi Android dalam 5 menit.</p>
                <p className="text-muted-foreground">Perangkat: {pairing.name} · Environment: {pairing.environment}</p>
                <p className="text-muted-foreground">QR hanya bisa dipakai sekali. Jika kedaluwarsa, buat QR baru.</p>
                <p className="text-muted-foreground">Setelah pairing, listener key akan muncul pada daftar di bawah.</p>
              </div>
            </div>
          ) : null}
          <form onSubmit={handleCreateListenerKey} className="mb-4 flex gap-3">
            <div className="flex-1 space-y-1">
              <Label htmlFor="listenerKeyName">Nama perangkat</Label>
              <Input id="listenerKeyName" value={listenerKeyName} onChange={e => setListenerKeyName(e.target.value)} required minLength={2} maxLength={80} placeholder="HP kasir" />
            </div>
            <div className="flex items-end">
              <Button type="submit"><IconPlus className="size-4" /> Buat key</Button>
            </div>
          </form>
          {newListenerKey ? (
            <div className="mb-4 rounded-lg border bg-muted/30 p-3 text-sm">
              <p className="mb-1 font-medium">Salin listener key sekarang. Key lengkap hanya ditampilkan sekali.</p>
              <div className="flex items-center gap-2">
                <code className="flex-1 break-all text-xs">{newListenerKey}</code>
                <Button variant="outline" size="sm" onClick={() => copy(newListenerKey)}><IconCopy className="size-4" /></Button>
              </div>
            </div>
          ) : null}
          <div className="rounded-lg border">
            <Table>
              <TableHeader><TableRow><TableHead>Perangkat</TableHead><TableHead>Prefix</TableHead><TableHead>Terakhir digunakan</TableHead><TableHead className="text-right">Aksi</TableHead></TableRow></TableHeader>
              <TableBody>
                {(listenerKeysQuery.data ?? []).length === 0 ? (
                  <TableRow><TableCell colSpan={4} className="text-muted-foreground py-6 text-center text-sm">Belum ada listener key.</TableCell></TableRow>
                ) : (
                  (listenerKeysQuery.data ?? []).map(k => (
                    <TableRow key={k.id}>
                      <TableCell className="font-medium">{k.name}</TableCell>
                      <TableCell><code className="text-xs">{k.prefix}…</code></TableCell>
                      <TableCell className="text-xs">{k.last_used_at ? formatDate(k.last_used_at) : 'Belum'}</TableCell>
                      <TableCell className="text-right"><Button variant="ghost" size="icon" className="size-8" onClick={() => handleDeleteListenerKey(k.id)}><IconTrash className="size-4" /></Button></TableCell>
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
