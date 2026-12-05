import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { IconBuildingBank, IconLoader2, IconTrash } from '@tabler/icons-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { api, getEnvironment, type CheckoutBranding } from '@/lib/api'
import { useQuery } from '@/hooks/use-query'

const solidColors = ['#b91c1c', '#15803d', '#0f766e', '#717a2f', '#3b82a0', '#be3455', '#a21caf', '#702c70']

function imageDataUrl(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('File logo tidak dapat dibaca.'))
    reader.onerror = () => reject(new Error('File logo tidak dapat dibaca.'))
    reader.readAsDataURL(file)
  })
}

export function PaymentPageView() {
  const brandingQuery = useQuery<CheckoutBranding>(() => api.checkoutBranding())
  const [merchantName, setMerchantName] = useState('')
  const [accentColor, setAccentColor] = useState('#0f172a')
  const [colorMode, setColorMode] = useState<'solid' | 'custom'>('solid')
  const [busy, setBusy] = useState(false)
  const environment = getEnvironment()
  const brand = brandingQuery.data
  const isPresetColor = solidColors.includes(accentColor.toLowerCase())

  useEffect(() => {
    if (!brand) return
    setMerchantName(brand.merchant_name)
    setAccentColor(brand.accent_color)
    setColorMode(solidColors.includes(brand.accent_color.toLowerCase()) ? 'solid' : 'custom')
  }, [brand])

  const saveBrand = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    try {
      await api.updateCheckoutBranding({ merchant_name: merchantName, accent_color: accentColor })
      brandingQuery.refresh()
      toast.success('Tampilan payment page berhasil disimpan.')
    } catch (error) {
      toast.error(`Pengaturan payment page gagal disimpan: ${(error as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  const uploadLogo = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file) return
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 1024 * 1024) {
      toast.error('Logo harus PNG, JPG, atau WebP dan maksimum 1 MB.')
      return
    }
    setBusy(true)
    try {
      const result = await api.uploadCheckoutLogo(await imageDataUrl(file))
      brandingQuery.refresh()
      if (result.cleanup_warning) toast.warning(result.cleanup_warning)
      else toast.success('Logo berhasil diperbarui.')
    } catch (error) {
      toast.error(`Logo gagal diunggah: ${(error as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  const deleteLogo = async () => {
    if (!window.confirm('Hapus logo dari hosted checkout?')) return
    setBusy(true)
    try {
      const result = await api.deleteCheckoutLogo()
      brandingQuery.refresh()
      if (result.cleanup_warning) toast.warning(result.cleanup_warning)
      else toast.success('Logo dihapus.')
    } catch (error) {
      toast.error(`Logo gagal dihapus: ${(error as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4 px-4 py-4 md:py-6 lg:px-6">
      {brandingQuery.error ? (
        <p role="alert" className="text-destructive text-sm">Gagal memuat pengaturan payment page: {brandingQuery.error}</p>
      ) : null}
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(280px,0.7fr)_minmax(0,1.3fr)]">
        <Card>
          <CardHeader>
            <CardTitle>Custom Payment Page</CardTitle>
            <CardDescription>
              Atur identitas dan warna halaman checkout untuk environment {environment}. Perubahan berlaku untuk checkout hosted berikutnya.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={saveBrand} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="paymentPageMerchantName">Nama usaha</Label>
                <Input
                  id="paymentPageMerchantName"
                  value={merchantName}
                  onChange={event => setMerchantName(event.target.value)}
                  minLength={2}
                  maxLength={80}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label>Tema warna</Label>
                <div className="grid grid-cols-2 rounded-md border p-1">
                  <Button
                    type="button"
                    variant={colorMode === 'solid' ? 'default' : 'ghost'}
                    onClick={() => {
                      setColorMode('solid')
                      if (!isPresetColor) setAccentColor(solidColors[0])
                    }}
                  >
                    Solid
                  </Button>
                  <Button type="button" variant={colorMode === 'custom' ? 'default' : 'ghost'} onClick={() => setColorMode('custom')}>
                    Custom
                  </Button>
                </div>
                {colorMode === 'solid' ? (
                  <div className="flex flex-wrap gap-2 pt-1" aria-label="Warna solid">
                    {solidColors.map(color => (
                      <button
                        key={color}
                        type="button"
                        aria-label={`Pilih warna ${color}`}
                        aria-pressed={accentColor.toLowerCase() === color}
                        onClick={() => setAccentColor(color)}
                        className={`size-9 rounded-full border-2 transition-transform hover:scale-105 ${
                          accentColor.toLowerCase() === color ? 'border-foreground ring-2 ring-ring ring-offset-2' : 'border-transparent'
                        }`}
                        style={{ backgroundColor: color }}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="flex items-center gap-3">
                    <Input
                      id="paymentPageCustomColor"
                      type="color"
                      aria-label="Pilih warna custom"
                      className="h-10 w-16 p-1"
                      value={accentColor}
                      onChange={event => setAccentColor(event.target.value)}
                    />
                    <span className="text-muted-foreground text-sm">{accentColor.toUpperCase()}</span>
                  </div>
                )}
                {colorMode === 'solid' && !isPresetColor ? (
                  <p className="text-muted-foreground text-xs">Warna tersimpan saat ini bukan preset. Pilih preset atau gunakan Custom.</p>
                ) : null}
              </div>

              <div className="space-y-2">
                <Label htmlFor="paymentPageLogo">Logo usaha</Label>
                <Input
                  id="paymentPageLogo"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={busy}
                  onChange={event => void uploadLogo(event)}
                />
                <p className="text-muted-foreground text-xs">PNG, JPG, atau WebP; maksimum 1 MB.</p>
                {brand?.logo_url ? (
                  <div className="flex items-center gap-3">
                    <img src={brand.logo_url} alt="Logo usaha" className="size-14 rounded-md border bg-white object-contain p-1" />
                    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void deleteLogo()}>
                      <IconTrash className="size-4" /> Hapus logo
                    </Button>
                  </div>
                ) : null}
              </div>

              <Button type="submit" disabled={busy || brandingQuery.loading}>
                {busy ? <IconLoader2 className="size-4 animate-spin" /> : null}
                Simpan tampilan
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Preview payment page</CardTitle>
            <CardDescription>Pratinjau akan mengikuti nama usaha, logo, dan warna pilihan Anda.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="overflow-hidden rounded-xl border bg-background shadow-sm sm:grid sm:grid-cols-[minmax(200px,0.85fr)_minmax(0,1.15fr)]">
              <section className="space-y-6 p-5 sm:p-6" style={{ backgroundColor: `${accentColor}12` }}>
                <div className="flex items-center gap-3">
                  {brand?.logo_url ? (
                    <img src={brand.logo_url} alt="" className="size-10 rounded-md border bg-white object-contain p-1" />
                  ) : null}
                  <h3 className="border-l-4 pl-3 font-semibold" style={{ borderColor: accentColor }}>
                    {merchantName || 'Nama usaha'}
                  </h3>
                </div>
                <div className="space-y-3">
                  <h4 className="font-medium">Ringkasan pembayaran</h4>
                  <dl className="space-y-2 text-sm">
                    <div><dt className="text-muted-foreground">Invoice</dt><dd className="font-medium">INV-CONTOH-001</dd></div>
                    <div><dt className="text-muted-foreground">Metode pembayaran</dt><dd>QRIS / Transfer rekening</dd></div>
                    <div className="flex items-center justify-between border-t pt-3" style={{ borderColor: `${accentColor}35` }}>
                      <dt className="font-medium">Total</dt><dd className="font-semibold">Rp 25.000</dd>
                    </div>
                  </dl>
                  <Badge variant="outline" style={{ borderColor: accentColor, color: accentColor }}>MENUNGGU PEMBAYARAN</Badge>
                </div>
              </section>
              <section className="space-y-4 p-5 sm:p-6">
                <div>
                  <h4 className="font-semibold">Instruksi pembayaran</h4>
                  <p className="text-muted-foreground mt-1 text-sm">Pastikan nominal dan informasi penerima sudah benar.</p>
                </div>
                <div className="mx-auto flex aspect-square max-h-48 items-center justify-center rounded-lg border bg-muted/20 p-5 sm:w-48" style={{ borderColor: `${accentColor}60` }}>
                  <IconBuildingBank className="size-16" style={{ color: accentColor }} />
                </div>
                <div className="space-y-1 rounded-lg border p-3 text-sm" style={{ borderColor: `${accentColor}35` }}>
                  <p className="font-medium">Perlindungan pembayaran</p>
                  <p className="text-muted-foreground">Periksa nama merchant dan nominal sebelum menyelesaikan pembayaran.</p>
                </div>
                <Button type="button" className="w-full" style={{ backgroundColor: accentColor }}>
                  Lanjutkan pembayaran
                </Button>
              </section>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
