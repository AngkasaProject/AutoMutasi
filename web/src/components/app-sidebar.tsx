import {
  IconLayoutDashboard,
  IconQrcode,
  IconReceipt2,
  IconArrowsUpDown,
  IconWebhook,
  IconKey,
  IconCode,
  IconBuildingBank,
  IconPalette,
  IconLink
} from '@tabler/icons-react'
import { useLocation, useNavigate } from 'react-router-dom'

import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar
} from '@/components/ui/sidebar'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'

interface NavItem {
  id: string
  label: string
  path: string
  icon: React.ReactNode
}

const groups: { label: string; items: NavItem[] }[] = [
  {
    label: 'Utama',
    items: [
      { id: 'overview', label: 'Ringkasan', path: '/dashboard', icon: <IconLayoutDashboard /> }
    ]
  },
  {
    label: 'Pembayaran',
    items: [
      { id: 'qris', label: 'QRIS merchant', path: '/dashboard/qris', icon: <IconQrcode /> },
      { id: 'accounts', label: 'Rekening', path: '/dashboard/accounts', icon: <IconBuildingBank /> },
      { id: 'transactions', label: 'Transaksi', path: '/dashboard/transactions', icon: <IconReceipt2 /> },
      { id: 'mutations', label: 'Mutasi masuk', path: '/dashboard/mutations', icon: <IconArrowsUpDown /> },
      { id: 'payment-links', label: 'PaymentLink', path: '/dashboard/payment-links', icon: <IconLink /> },
      { id: 'payment-page', label: 'Branding checkout', path: '/dashboard/payment-page', icon: <IconPalette /> }
    ]
  },
  {
    label: 'Integrasi',
    items: [
      { id: 'api-keys', label: 'API Key', path: '/dashboard/api-keys', icon: <IconKey /> },
      { id: 'webhooks', label: 'Webhook', path: '/dashboard/webhooks', icon: <IconWebhook /> },
      { id: 'api-docs', label: 'API Docs', path: '/dashboard/api-docs', icon: <IconCode /> }
    ]
  }
]

export function AppSidebar({ username, onLogout }: { username: string; onLogout: () => void }) {
  const { open, mobileOpen, setMobileOpen } = useSidebar()
  const expanded = open || mobileOpen
  const location = useLocation()
  const navigate = useNavigate()

  return (
    <Sidebar>
      <SidebarHeader>
        <div className="flex items-center gap-2">
          <img
            src="/automutasi-icon.png"
            alt=""
            className="size-8 rounded-lg bg-white object-contain p-0.5"
          />
          {expanded ? (
            <div className="flex flex-col">
              <span className="text-sm font-black leading-none tracking-tight">AutoMutasi</span>
              <span className="text-muted-foreground text-[10px]">Detail · v1.5.0</span>
            </div>
          ) : null}
        </div>
      </SidebarHeader>
      <Separator />
      <SidebarContent>
        {groups.map(group => (
          <SidebarGroup key={group.label}>
            <SidebarGroupLabel>{group.label}</SidebarGroupLabel>
            <SidebarMenu>
              {group.items.map(item => {
                const active = location.pathname === item.path
                return (
                  <SidebarMenuItem key={item.id}>
                    <SidebarMenuButton
                      isActive={active}
                      tooltip={item.label}
                      onClick={() => {
                        navigate(item.path)
                        setMobileOpen(false)
                      }}
                    >
                      {item.icon}
                      {expanded ? <span className="truncate">{item.label}</span> : null}
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                )
              })}
            </SidebarMenu>
          </SidebarGroup>
        ))}
      </SidebarContent>
      <SidebarFooter>
        <Separator className="mb-2" />
        <div className={`flex items-center gap-2 ${!expanded ? 'justify-center' : ''}`}>
          <Avatar className="size-7">
            <AvatarFallback className="text-[10px]">
              {username.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          {expanded ? (
            <div className="flex min-w-0 flex-1 items-center justify-between gap-2">
              <span className="text-muted-foreground truncate text-xs">{username}</span>
              <Button variant="ghost" size="sm" onClick={onLogout} className="h-7 px-2 text-xs">
                Keluar
              </Button>
            </div>
          ) : null}
        </div>
      </SidebarFooter>
    </Sidebar>
  )
}
