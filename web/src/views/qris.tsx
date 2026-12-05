import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { IconUpload, IconX, IconTrash } from '@tabler/icons-react'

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
import { api, type QrisProfile } from '@/lib/api'
import { useQuery } from '@/hooks/use-query'

function calculateCrc16(text: string) {
  let crc = 0xffff
  for (let i = 0; i < text.length; i++) {
    crc ^= text.charCodeAt(i) << 8
    for (let bit = 0; bit < 8; bit++) crc = crc & 0x8000 ? (crc << 1) ^ 0x1021 : crc << 1
  }
  return (crc & 0xffff).toString(16).padStart(4, '0').toUpperCase()
}

function isValidQrisPayload(payload: string) {
  const value = payload.trim()
  const checksum = value.match(/6304([0-9A-F]{4})$/i)
  if (!value.startsWith('000201') || !value.includes('5802ID') || !checksum) return false
  return calculateCrc16(value.slice(0, -4)) === checksum[1].toUpperCase()
}

function readImageDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Gambar tidak dapat dibaca.'))
    reader.onerror = () => reject(new Error('Gambar tidak dapat dibaca.'))
    reader.readAsDataURL(file)
  })
}

export function QrisView() {
  const profilesQuery = useQuery<QrisProfile[]>(() => api.qrisProfiles(), [], 15000)
  const refresh = profilesQuery.refresh
  const [name, setName] = useState('')
  const [payload, setPayload] = useState('')
  const [imageDataUrl, setImageDataUrl] = useState('')
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [status, setStatus] = useState<{ message: string; type: 'error' | 'success' | '' }>({
    message: '',
    type: ''
  })
  const [saving, setSaving] = useState(false)
  const fileInput = useRef<HTMLInputElement>(null)

  const profiles = profilesQuery.data ?? []

  const handleImage = async (file: File | null) => {
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setStatus({ message: 'Pilih gambar PNG, JPG, atau WebP.', type: 'error' })
      return
    }
    if (file.size > 8 * 1024 * 1024) {
      setStatus({ message: 'Ukuran gambar melebihi batas 8 MB.', type: 'error' })
      return
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    const url = URL.createObjectURL(file)
    setPreviewUrl(url)
    if (!name.trim()) setName(file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim())
    setPayload('')
    setImageDataUrl('')
    setStatus({ message: '', type: '' })
    try {
      const bitmap = await createImageBitmap(file)
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const ctx = canvas.getContext('2d', { willReadFrequently: true })
      if (!ctx) throw new Error('Canvas tidak dapat dibuka.')
      ctx.drawImage(bitmap, 0, 0)
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const { default: jsQR } = await import('jsqr')
      const code = jsQR(imageData.data, imageData.width, imageData.height, {
        inversionAttempts: 'attemptBoth'
      })
      if (!code) {
        setStatus({ message: 'QR tidak ditemukan. Coba gambar yang lebih jelas.', type: 'error' })
        return
      }
      if (!isValidQrisPayload(code.data)) {
        setStatus({ message: 'Kode terbaca, tetapi bukan payload QRIS Indonesia yang valid.', type: 'error' })
        return
      }
      setPayload(code.data.trim())
      setImageDataUrl(await readImageDataUrl(file))
      setStatus({ message: 'QRIS berhasil dibaca dan checksum valid.', type: 'success' })
    } catch (error) {
      setStatus({ message: `Gambar tidak dapat dibaca: ${(error as Error).message}`, type: 'error' })
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!isValidQrisPayload(payload)) {
      setStatus({ message: 'QRIS tidak valid. Pilih gambar QR yang jelas.', type: 'error' })
      return
    }
    setSaving(true)
    try {
      await api.createQrisProfile(name, payload, imageDataUrl || undefined)
      toast.success('Profil QRIS berhasil ditambahkan.')
      setName('')
      setPayload('')
      setImageDataUrl('')
      if (previewUrl) URL.revokeObjectURL(previewUrl)
      setPreviewUrl(null)
      setImageDataUrl('')
      setStatus({ message: '', type: '' })
      refresh()
    } catch (error) {
      toast.error(`Profil QRIS gagal disimpan: ${(error as Error).message}`)
    } finally {
      setSaving(false)
    }
  }

  const handleToggle = async (id: string, active: boolean) => {
    try {
      await api.updateQrisProfile(id, { active: !active })
      toast.success(active ? 'Profil dinonaktifkan.' : 'Profil dijadikan aktif.')
      refresh()
    } catch (error) {
      toast.error(`Perubahan gagal: ${(error as Error).message}`)
    }
  }

  const handleDelete = async (id: string) => {
    if (!window.confirm('Hapus profil QRIS ini?')) return
    try {
      await api.deleteQrisProfile(id)
      toast.success('Profil QRIS dihapus.')
      refresh()
    } catch (error) {
      toast.error(`Hapus gagal: ${(error as Error).message}`)
    }
  }

  const clearImage = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreviewUrl(null)
    if (fileInput.current) fileInput.current.value = ''
    setStatus({ message: '', type: '' })
  }

  return (
    <div className="flex flex-col gap-4 py-4 md:py-6 px-4 lg:px-6">
      <Card>
        <CardHeader>
          <CardTitle>Tambah QRIS merchant</CardTitle>
          <CardDescription>
            Unggah gambar QRIS (PNG, JPG, atau WebP, maksimum 8 MB). Payload diverifikasi di browser dan gambar sumber tersimpan untuk pratinjau admin.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="grid gap-4 md:grid-cols-2">
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="qrisName">Nama profil</Label>
                <Input
                  id="qrisName"
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="QRIS merchant utama"
                  required
                  minLength={2}
                  maxLength={80}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="qrisImage">Gambar QRIS</Label>
                <Input
                  ref={fileInput}
                  id="qrisImage"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={e => handleImage(e.currentTarget.files?.[0] ?? null)}
                />
              </div>
              {previewUrl ? (
                <div className="relative inline-block">
                  <img src={previewUrl} alt="Pratinjau QRIS" className="size-32 rounded-lg border" />
                  <button
                    type="button"
                    onClick={clearImage}
                    className="bg-destructive text-destructive-foreground absolute -right-2 -top-2 flex size-6 items-center justify-center rounded-full"
                  >
                    <IconX className="size-3.5" />
                  </button>
                </div>
              ) : null}
              {status.message ? (
                <p className={`text-sm ${status.type === 'error' ? 'text-destructive' : 'text-primary'}`}>
                  {status.message}
                </p>
              ) : null}
              <Button type="submit" disabled={saving || !payload}>
                <IconUpload className="size-4" />
                {saving ? 'Menyimpan…' : 'Simpan profil'}
              </Button>
            </div>
            <div className="rounded-lg border bg-muted/30 p-3 text-xs">
              <p className="text-muted-foreground">
                Bundle lokal <code>jsQR</code> membaca kode dan memeriksa payload/CRC di browser; payload
                disimpan untuk proses server, tetapi tidak ditampilkan. Setiap profil memiliki ID QR acak
                empat digit. Hanya satu profil aktif per environment.
              </p>
            </div>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Profil QRIS tersimpan</CardTitle>
          <CardDescription>{profiles.length} profil pada lingkungan aktif</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ID QR</TableHead>
                  <TableHead>Nama</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Dibuat</TableHead>
                  <TableHead className="text-right">Aksi</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {profiles.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={5} className="text-muted-foreground py-8 text-center text-sm">
                      Belum ada profil QRIS.
                    </TableCell>
                  </TableRow>
                ) : (
                  profiles.map(profile => (
                    <TableRow key={profile.qris_id}>
                      <TableCell>
                        <code className="text-xs font-medium">{profile.qris_id}</code>
                      </TableCell>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          {profile.image_url ? (
                            <img src={profile.image_url} alt="" className="size-8 rounded border object-cover" />
                          ) : null}
                          <span>{profile.name}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={profile.active ? 'default' : 'outline'}>
                          {profile.active ? 'Aktif' : 'Nonaktif'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-xs">
                        {new Date(profile.created_at).toLocaleDateString('id-ID', {
                          day: 'numeric',
                          month: 'short',
                          year: 'numeric'
                        })}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="outline" size="sm" onClick={() => handleToggle(profile.qris_id, profile.active)}>
                          {profile.active ? 'Nonaktifkan' : 'Aktifkan'}
                        </Button>
                        <Button variant="ghost" size="icon" className="ml-1 size-8" onClick={() => handleDelete(profile.qris_id)}>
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
