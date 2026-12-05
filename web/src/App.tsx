import { useCallback, useEffect, useState } from 'react'
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom'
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
import { DocumentsView } from '@/views/documents'
import { ApiDocsView } from '@/views/api-docs'
import { AccountsView } from '@/views/accounts'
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
            <Route path="/" element={<OverviewView />} />
            <Route path="/qris" element={<QrisView />} />
            <Route path="/transactions" element={<TransactionsView />} />
            <Route path="/mutations" element={<MutationsView />} />
            <Route path="/accounts" element={<AccountsView />} />
            <Route path="/webhooks" element={<WebhooksView />} />
            <Route path="/api-keys" element={<ApiKeysView />} />
            <Route path="/documents" element={<DocumentsView />} />
            <Route path="/api-docs" element={<ApiDocsView />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </SidebarInset>
      <Toaster />
    </SidebarProvider>
  )
}

export default function App() {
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
      })
      .catch(() => setUsername(null))
      .finally(() => setChecking(false))
  }, [])

  const handleLogin = (account: { username: string; must_change_password: boolean }) => {
    setUsername(account.username)
    setMustChangePassword(Boolean(account.must_change_password))
  }

  const handleLogout = async () => {
    try {
      await api.logout()
    } catch {
      // ignore
    }
    setUsername(null)
    setMustChangePassword(false)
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
    <HashRouter>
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
    </HashRouter>
  )
}
