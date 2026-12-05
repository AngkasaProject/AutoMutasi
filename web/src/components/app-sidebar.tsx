import {
  IconLayoutDashboard,
  IconQrcode,
  IconReceipt2,
  IconArrowsUpDown,
  IconWebhook,
  IconKey,
  IconFileText,
  IconCode,
  IconBuildingBank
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
    label: 'QRIS',
    items: [
      { id: 'overview', label: 'Ringkasan', path: '/', icon: <IconLayoutDashboard /> },
      { id: 'qris', label: 'QRIS merchant', path: '/qris', icon: <IconQrcode /> },
      { id: 'transactions', label: 'Transaksi', path: '/transactions', icon: <IconReceipt2 /> },
      { id: 'mutations', label: 'Mutasi masuk', path: '/mutations', icon: <IconArrowsUpDown /> },
      { id: 'accounts', label: 'Rekening', path: '/accounts', icon: <IconBuildingBank /> }
    ]
  },
  {
    label: 'Developer',
    items: [
      { id: 'webhooks', label: 'Webhook', path: '/webhooks', icon: <IconWebhook /> },
      { id: 'api-keys', label: 'API Key', path: '/api-keys', icon: <IconKey /> },
      { id: 'documents', label: 'Document', path: '/documents', icon: <IconFileText /> },
      { id: 'api-docs', label: 'API Docs & Plugin', path: '/api-docs', icon: <IconCode /> }
    ]
  }
]

export function AppSidebar({ username, onLogout }: { username: string; onLogout: () => void }) {
  const { open } = useSidebar()
  const location = useLocation()
  const navigate = useNavigate()

  return (
    <Sidebar>
      <SidebarHeader>
        <div className="flex items-center gap-2">
          <div className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground text-sm font-bold">
            Q
          </div>
          {open ? (
            <div className="flex flex-col">
              <span className="text-sm font-semibold leading-none">QRIS Gateway</span>
              <span className="text-muted-foreground text-[10px]">Ruang operasional</span>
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
                      onClick={() => navigate(item.path)}
                    >
                      {item.icon}
                      {open ? <span className="truncate">{item.label}</span> : null}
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
        <div className={`flex items-center gap-2 ${!open ? 'justify-center' : ''}`}>
          <Avatar className="size-7">
            <AvatarFallback className="text-[10px]">
              {username.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          {open ? (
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
