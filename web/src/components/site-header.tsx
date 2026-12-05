import { useLocation } from 'react-router-dom'
import { IconKey, IconLogout } from '@tabler/icons-react'

import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator
} from '@/components/ui/breadcrumb'
import { Separator } from '@/components/ui/separator'
import { SidebarTrigger } from '@/components/ui/sidebar'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from '@/components/ui/dropdown-menu'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import {
  type Environment,
  getEnvironment,
  setEnvironment as persistEnvironment
} from '@/lib/api'

const pageTitles: Record<string, string> = {
  '/dashboard': 'Ringkasan',
  '/dashboard/qris': 'QRIS merchant',
  '/dashboard/transactions': 'Transaksi',
  '/dashboard/mutations': 'Mutasi masuk',
  '/dashboard/accounts': 'Rekening',
  '/dashboard/payment-page': 'Branding checkout',
  '/dashboard/payment-links': 'PaymentLink',
  '/dashboard/webhooks': 'Webhook',
  '/dashboard/api-keys': 'API Key',
  '/dashboard/api-docs': 'API Docs'
}

export function SiteHeader({
  username,
  onChangePassword,
  onLogout
}: {
  username: string
  onChangePassword: () => void
  onLogout: () => void
}) {
  const location = useLocation()
  const pageTitle = pageTitles[location.pathname] ?? 'Dashboard'
  const currentEnv = getEnvironment()

  const switchEnv = (env: Environment) => {
    persistEnvironment(env)
    window.location.reload()
  }

  return (
    <header className="bg-background/95 supports-[backdrop-filter]:bg-background/60 sticky top-0 z-30 flex h-14 shrink-0 items-center gap-2 border-b backdrop-blur">
      <div className="flex items-center gap-2 px-3">
        <SidebarTrigger />
        <Separator orientation="vertical" className="mr-1 h-4" />
        <Breadcrumb>
          <BreadcrumbList>
            <BreadcrumbItem className="hidden md:block">
              <BreadcrumbLink href="/">AutoMutasi</BreadcrumbLink>
            </BreadcrumbItem>
            <BreadcrumbSeparator className="hidden md:block" />
            <BreadcrumbItem>
              <BreadcrumbPage>{pageTitle}</BreadcrumbPage>
            </BreadcrumbItem>
          </BreadcrumbList>
        </Breadcrumb>
      </div>
      <div className="ml-auto flex items-center gap-2 px-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm" className="gap-1.5">
              <span
                className={`size-1.5 rounded-full ${
                  currentEnv === 'production' ? 'bg-red-500' : 'bg-green-500'
                }`}
              />
              {currentEnv === 'production' ? 'Production' : 'Sandbox'}
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel>Lingkungan</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => switchEnv('sandbox')}>
              <span className="size-1.5 rounded-full bg-green-500" /> Sandbox
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => switchEnv('production')}>
              <span className="size-1.5 rounded-full bg-red-500" /> Production
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              aria-label="Menu akun"
              className="focus-visible:ring-ring/50 rounded-full focus-visible:ring-[3px] focus-visible:outline-none"
            >
              <Avatar className="size-7">
                <AvatarFallback className="text-[10px]">
                  {username.slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel className="truncate">{username}</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onChangePassword}>
              <IconKey className="size-4" /> Ganti password
            </DropdownMenuItem>
            <DropdownMenuItem variant="destructive" onClick={onLogout}>
              <IconLogout className="size-4" /> Keluar
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
