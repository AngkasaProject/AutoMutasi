import { useEffect, useState } from 'react'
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
import { api, getEnvironment, type ApiKey, type CheckoutBranding, type CheckoutReturnOrigin, type ListenerKey } from '@/lib/api'
import { useQuery } from '@/hooks/use-query'

const formatDate = (value: string) =>
  value ? new Date(value).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—'

function imageDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('File logo tidak dapat dibaca.'))
    reader.onerror = () => reject(new Error('File logo tidak dapat dibaca.'))
    reader.readAsDataURL(file)
  })
}

export function ApiKeysView() {
  const apiKeysQuery = useQuery<ApiKey[]>(() => api.apiKeys(), [], 15000)
  const listenerKeysQuery = useQuery<ListenerKey[]>(() => api.listenerKeys(), [], 15000)
  const returnOriginsQuery = useQuery<CheckoutReturnOrigin[]>(() => api.checkoutReturnOrigins(), [], 15000)
  const brandingQuery = useQuery<CheckoutBranding>(() => api.checkoutBranding())
  const refresh = () => {
    apiKeysQuery.refresh()
    listenerKeysQuery.refresh()
    returnOriginsQuery.refresh()
  }
  const [apiKeyName, setApiKeyName] = useState('')
  const [listenerKeyName, setListenerKeyName] = useState('')
  const [returnOrigin, setReturnOrigin] = useState('')
  const [pairingName, setPairingName] = useState('')
  const [merchantName, setMerchantName] = useState('')
  const [accentColor, setAccentColor] = useState('#0f172a')
  const [brandingBusy, setBrandingBusy] = useState(false)
  const [newApiKey, setNewApiKey] = useState('')
  const [newListenerKey, setNewListenerKey] = useState('')
  const [pairing, setPairing] = useState<Awaited<ReturnType<typeof api.createListenerPairing>> | null>(null)
  const origin = window.location.origin
  const environment = getEnvironment()
  useEffect(() => {
    if (!brandingQuery.data) return
    setMerchantName(brandingQuery.data.merchant_name)
    setAccentColor(brandingQuery.data.accent_color)
  }, [brandingQuery.data])
  const endpointGroups = [
    {
      title: 'REST API',
      description: 'Gunakan API Key REST pada header X-API-Key.',
      endpoints: [
        { method: 'GET', label: 'Daftar rekening aktif', url: `${origin}/api/v1/accounts` },
        { method: 'POST', label: 'Buat order QRIS atau transfer', url: `${origin}/api/v1/orders` },
        { method: 'GET', label: 'Cek status order', url: `${origin}/api/v1/orders/{invoice_id}` }
      ]
    },
    {
      title: 'Android listener',
      description: `Gunakan Listener API Key pada header Authorization: Bearer <key> untuk environment ${environment}.`,
      endpoints: [
        { method: 'GET', label: 'Cek koneksi', url: `${origin}/api/listener/${environment}/health` },
        { method: 'GET', label: 'Daftar rekening listener', url: `${origin}/api/listener/${environment}/accounts` },
        { method: 'POST', label: 'Kirim mutasi masuk', url: `${origin}/api/listener/${environment}/mutations` }
      ]
    },
    {
      title: 'Hosted checkout',
      description: 'Endpoint halaman checkout memakai token link; rotasi link memakai API Key REST.',
      endpoints: [
        { method: 'GET', label: 'Instruksi hosted checkout', url: `${origin}/api/public/checkout/{token}` },
        { method: 'GET', label: 'Status hosted checkout', url: `${origin}/api/public/checkout/{token}/status` },
        { method: 'POST', label: 'Rotasi link berdasarkan invoice', url: `${origin}/api/v1/orders/{invoice_id}/checkout-link` }
      ]
    }
  ]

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

  const handleSaveBranding = async (event: React.FormEvent) => {
    event.preventDefault()
    setBrandingBusy(true)
    try {
      await api.updateCheckoutBranding({ merchant_name: merchantName, accent_color: accentColor })
      brandingQuery.refresh()
      toast.success('Brand checkout berhasil disimpan.')
    } catch (error) {
      toast.error(`Pengaturan brand gagal disimpan: ${(error as Error).message}`)
    } finally {
      setBrandingBusy(false)
    }
  }

  const handleUploadLogo = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 1024 * 1024) {
      toast.error('Logo harus PNG, JPG, atau WebP dan maksimum 1 MB.')
      return
    }
    setBrandingBusy(true)
    try {
      const result = await api.uploadCheckoutLogo(await imageDataUrl(file))
      brandingQuery.refresh()
      if (result.cleanup_warning) toast.warning(result.cleanup_warning)
      else toast.success('Logo checkout berhasil diperbarui.')
    } catch (error) {
      toast.error(`Logo gagal diunggah: ${(error as Error).message}`)
    } finally {
      setBrandingBusy(false)
    }
  }

  const handleDeleteLogo = async () => {
    if (!window.confirm('Hapus logo dari hosted checkout?')) return
    setBrandingBusy(true)
    try {
      const result = await api.deleteCheckoutLogo()
      brandingQuery.refresh()
      if (result.cleanup_warning) toast.warning(result.cleanup_warning)
      else toast.success('Logo checkout dihapus.')
    } catch (error) {
      toast.error(`Logo gagal dihapus: ${(error as Error).message}`)
    } finally {
      setBrandingBusy(false)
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
          <CardTitle>URL endpoint integrasi</CardTitle>
          <CardDescription>
            Alamat ini mengikuti server dashboard saat ini. Environment aktif: <strong>{environment}</strong>.
            API Key terikat pada environment saat dibuat.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {endpointGroups.map(group => (
            <section key={group.title} className="space-y-2">
              <div>
                <h3 className="font-medium">{group.title}</h3>
                <p className="text-muted-foreground text-xs">{group.description}</p>
              </div>
              <div className="divide-y rounded-lg border">
                {group.endpoints.map(endpoint => (
                  <div key={endpoint.url} className="flex items-center gap-3 p-3">
                    <span className="bg-muted w-12 shrink-0 rounded px-1.5 py-1 text-center text-xs font-semibold">
                      {endpoint.method}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{endpoint.label}</p>
                      <code className="text-muted-foreground block break-all text-xs">{endpoint.url}</code>
                    </div>
                    <Button
                      variant="outline"
                      size="icon"
                      aria-label={`Salin URL ${endpoint.label}`}
                      onClick={() => void copy(endpoint.url)}
                    >
                      <IconCopy className="size-4" />
                    </Button>
                  </div>
                ))}
              </div>
            </section>
          ))}
          <p className="rounded-md border border-amber-500/30 bg-amber-500/5 p-3 text-xs">
            Simpan API Key REST hanya di backend aplikasi Anda. Jangan menaruh key di source code browser,
            aplikasi mobile pengguna, atau repositori publik.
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
          <CardTitle>Brand hosted checkout</CardTitle>
          <CardDescription>
            Satu profil untuk environment {environment}. Informasi nominal, status, QRIS, dan rekening tetap ditentukan oleh order.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {brandingQuery.error ? <p role="alert" className="text-destructive text-sm">Gagal memuat branding: {brandingQuery.error}</p> : null}
          <form onSubmit={handleSaveBranding} className="grid gap-4 sm:grid-cols-[1fr_auto]">
            <div className="space-y-2">
              <Label htmlFor="checkoutMerchantName">Nama merchant</Label>
              <Input
                id="checkoutMerchantName"
                value={merchantName}
                onChange={event => setMerchantName(event.target.value)}
                minLength={2}
                maxLength={80}
                required
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="checkoutAccentColor">Warna brand</Label>
              <Input
                id="checkoutAccentColor"
                type="color"
                className="w-20 p-1"
                value={accentColor}
                onChange={event => setAccentColor(event.target.value)}
              />
            </div>
            <div className="flex items-center gap-3 sm:col-span-2">
              {brandingQuery.data?.logo_url ? (
                <img src={brandingQuery.data.logo_url} alt="Logo merchant" className="size-12 rounded border object-contain p-1" />
              ) : null}
              <div className="min-w-0 flex-1 space-y-1">
                <Label htmlFor="checkoutBrandLogo">Logo merchant</Label>
                <Input
                  id="checkoutBrandLogo"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={brandingBusy}
                  onChange={event => void handleUploadLogo(event)}
                />
                <p className="text-muted-foreground text-xs">PNG, JPG, atau WebP; maksimum 1 MB. SVG/HTML tidak diterima.</p>
              </div>
              {brandingQuery.data?.logo_url ? (
                <Button type="button" variant="outline" disabled={brandingBusy} onClick={() => void handleDeleteLogo()}>
                  <IconTrash className="size-4" /> Hapus logo
                </Button>
              ) : null}
            </div>
            <div className="sm:col-span-2">
              <Button type="submit" disabled={brandingBusy || brandingQuery.loading}>Simpan branding</Button>
            </div>
          </form>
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
