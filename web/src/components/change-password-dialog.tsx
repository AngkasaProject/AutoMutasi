import { useState } from 'react'
import { toast } from 'sonner'
import { IconKey, IconLoader2 } from '@tabler/icons-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { api } from '@/lib/api'

export function ChangePasswordDialog({
  open,
  forced,
  onOpenChange,
  onSuccess
}: {
  open: boolean
  forced: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: () => void
}) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError('')
    if (next.length < 8) return setError('Password baru minimal 8 karakter')
    if (next !== confirm) return setError('Konfirmasi password tidak sama')
    if (next === current) return setError('Password baru harus berbeda dari password lama')
    setLoading(true)
    try {
      await api.changePassword(current, next)
      toast.success('Password berhasil diganti.')
      setCurrent('')
      setNext('')
      setConfirm('')
      onSuccess()
      onOpenChange(false)
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={value => {
        if (!value && forced) return
        onOpenChange(value)
      }}
    >
      <DialogContent
        onEscapeKeyDown={e => forced && e.preventDefault()}
        onInteractOutside={e => forced && e.preventDefault()}
        className="[&>button]:hidden"
      >
        <DialogHeader>
          <DialogTitle>{forced ? 'Ganti password awal' : 'Ganti password'}</DialogTitle>
          <DialogDescription>
            {forced
              ? 'Password dari BOOTSTRAP_ADMIN_PASSWORD hanya untuk login pertama. Ganti sekarang sebelum melanjutkan.'
              : 'Masukkan password lama lalu password baru minimal 8 karakter.'}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="currentPassword">Password lama</Label>
            <Input
              id="currentPassword"
              type="password"
              value={current}
              onChange={e => setCurrent(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="newPassword">Password baru</Label>
            <Input
              id="newPassword"
              type="password"
              value={next}
              onChange={e => setNext(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirmPassword">Ulangi password baru</Label>
            <Input
              id="confirmPassword"
              type="password"
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />
          </div>
          {error ? <p className="text-destructive text-sm">{error}</p> : null}
          <DialogFooter>
            {forced ? null : (
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Batal
              </Button>
            )}
            <Button type="submit" disabled={loading}>
              {loading ? <IconLoader2 className="size-4 animate-spin" /> : <IconKey className="size-4" />}
              Simpan password
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
