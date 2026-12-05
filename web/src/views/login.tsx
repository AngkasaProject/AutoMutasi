import { useState } from 'react'
import { IconLoader2, IconLogin } from '@tabler/icons-react'
import { api, setEnvironment, type Environment } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'

export function LoginView({
  onSuccess
}: {
  onSuccess: (account: { username: string; must_change_password: boolean }) => void
}) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [env, setEnv] = useState<Environment>(
    localStorage.getItem('qris-dashboard-environment') === 'production' ? 'production' : 'sandbox'
  )
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)
    setError('')
    try {
      setEnvironment(env)
      const account = await api.login(username, password)
      onSuccess({ username: account.username, must_change_password: account.must_change_password })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="bg-muted/40 flex min-h-svh items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center">
          <img
            src="/automutasi-icon.png"
            alt=""
            className="mx-auto mb-3 size-12 rounded-xl bg-white object-contain p-0.5 shadow-sm"
          />
          <h1 className="text-xl font-black tracking-tight">Selamat datang kembali.</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Masuk untuk mengelola QRIS, transaksi, dan integrasi pembayaran Anda.
          </p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="username">Username</Label>
            <Input
              id="username"
              value={username}
              onChange={e => setUsername(e.target.value)}
              autoComplete="username"
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete="current-password"
              required
            />
          </div>
          <div className="space-y-2">
            <Label>Lingkungan</Label>
            <Select value={env} onValueChange={v => setEnv(v as Environment)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="sandbox">Sandbox</SelectItem>
                <SelectItem value="production">Production</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {error ? <p className="text-destructive text-sm">{error}</p> : null}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? <IconLoader2 className="size-4 animate-spin" /> : <IconLogin className="size-4" />}
            Masuk ke dashboard
          </Button>
        </form>
      </div>
    </div>
  )
}
