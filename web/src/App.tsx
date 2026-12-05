import { useCallback, useEffect, useState } from 'react'
import { HashRouter, Routes, Route, Navigate, useLocation, useNavigate } from 'react-router-dom'
import { Toaster } from '@/components/ui/sonner'
import { SidebarProvider, SidebarInset } from '@/components/ui/sidebar'
import { AppSidebar } from '@/components/app-sidebar'
import { SiteHeader } from '@/components/site-header'
import { ChangePasswordDialog } from '@/components/change-password-dialog'
import { LoginView } from '@/views/login'
import { OverviewView } from '@/views/overview'
import { QrisView } from '@/views/qris'
import { TransactionsView } from '@/views/transactions'
import { MutationsView } from '@/views/mutations'
import { WebhooksView } from '@/views/webhooks'
import { ApiKeysView } from '@/views/api-keys'
import { ApiDocsView } from '@/views/api-docs'
import { AccountsView } from '@/views/accounts'
import { PaymentPageView } from '@/views/payment-page'
import { PaymentLinksView } from '@/views/payment-links'
import { CheckoutView } from '@/views/checkout'
import { LandingView } from '@/views/landing'
import { api } from '@/lib/api'

function DashboardRoutes({
  username,
  onChangePassword,
  onLogout
}: {
  username: string
  onChangePassword: () => void
  onLogout: () => void
}) {
  return (
    <SidebarProvider>
      <AppSidebar username={username} onLogout={onLogout} />
      <SidebarInset>
        <SiteHeader username={username} onChangePassword={onChangePassword} onLogout={onLogout} />
        <div className="flex flex-1 flex-col">
          <Routes>
            <Route path="/dashboard" element={<OverviewView />} />
            <Route path="/dashboard/qris" element={<QrisView />} />
            <Route path="/dashboard/transactions" element={<TransactionsView />} />
            <Route path="/dashboard/mutations" element={<MutationsView />} />
            <Route path="/dashboard/accounts" element={<AccountsView />} />
            <Route path="/dashboard/payment-page" element={<PaymentPageView />} />
            <Route path="/dashboard/payment-links" element={<PaymentLinksView />} />
            <Route path="/dashboard/webhooks" element={<WebhooksView />} />
            <Route path="/dashboard/api-keys" element={<ApiKeysView />} />
            <Route path="/dashboard/documents" element={<Navigate to="/dashboard/api-docs" replace />} />
            <Route path="/dashboard/api-docs" element={<ApiDocsView />} />
            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </div>
      </SidebarInset>
      <Toaster />
    </SidebarProvider>
  )
}

function AuthenticatedApp() {
  const navigate = useNavigate()
  const location = useLocation()
  const [username, setUsername] = useState<string | null>(null)
  const [mustChangePassword, setMustChangePassword] = useState(false)
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false)
  const [checking, setChecking] = useState(true)

  useEffect(() => {
    api
      .me()
      .then(account => {
        setUsername(account.username)
        setMustChangePassword(Boolean(account.must_change_password))
        if (location.pathname === '/login') navigate('/dashboard', { replace: true })
      })
      .catch(() => setUsername(null))
      .finally(() => setChecking(false))
  }, [location.pathname, navigate])

  const handleLogin = (account: { username: string; must_change_password: boolean }) => {
    setUsername(account.username)
    setMustChangePassword(Boolean(account.must_change_password))
    navigate('/dashboard', { replace: true })
  }

  const handleLogout = async () => {
    try {
      await api.logout()
    } catch {
      // ignore
    }
    setUsername(null)
    setMustChangePassword(false)
    navigate('/login', { replace: true })
  }

  const handlePasswordChanged = useCallback(() => {
    setMustChangePassword(false)
    setPasswordDialogOpen(false)
  }, [])

  if (checking) {
    return (
      <div className="bg-background flex min-h-svh items-center justify-center">
        <div className="text-muted-foreground text-sm">Memuat?</div>
      </div>
    )
  }

  if (!username) {
    return (
      <>
        <LoginView onSuccess={handleLogin} />
        <Toaster />
      </>
    )
  }

  return (
    <>
      <DashboardRoutes
        username={username}
        onChangePassword={() => setPasswordDialogOpen(true)}
        onLogout={handleLogout}
      />
      <ChangePasswordDialog
        open={passwordDialogOpen || mustChangePassword}
        forced={mustChangePassword}
        onOpenChange={setPasswordDialogOpen}
        onSuccess={handlePasswordChanged}
      />
    </>
  )
}

function AppRoutes() {
  const location = useLocation()
  const legacyDashboardPaths: Record<string, string> = {
    '/qris': '/dashboard/qris',
    '/transactions': '/dashboard/transactions',
    '/mutations': '/dashboard/mutations',
    '/accounts': '/dashboard/accounts',
    '/webhooks': '/dashboard/webhooks',
    '/api-keys': '/dashboard/api-keys',
    '/documents': '/docs'
  }
  if (location.pathname.startsWith('/pay/')) {
    return <CheckoutView token={location.pathname.slice('/pay/'.length)} />
  }
  if (legacyDashboardPaths[location.pathname]) {
    return <Navigate to={legacyDashboardPaths[location.pathname]} replace />
  }
  if (location.pathname === '/docs' || location.pathname === '/api-docs') {
    return (
      <div className="bg-background min-h-svh">
        <header className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4 sm:px-8">
          <a href="/#/" className="flex items-center gap-2 font-black tracking-tight">
            <img src="/automutasi-icon.png" alt="" className="size-8 rounded-lg bg-white object-contain p-0.5" />
            AutoMutasi
          </a>
          <a href="/#/login" className="text-primary text-sm font-medium">Masuk dashboard</a>
        </header>
        <ApiDocsView />
      </div>
    )
  }
  if (location.pathname === '/') return <LandingView />
  if (location.pathname === '/login' || location.pathname.startsWith('/dashboard')) return <AuthenticatedApp />
  return <Navigate to="/" replace />
}

export default function App() {
  return (
    <HashRouter>
      <AppRoutes />
    </HashRouter>
  )
}
