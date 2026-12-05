import { Link } from 'react-router-dom'
import {
  IconBuildingBank,
  IconCode,
  IconKey,
  IconPalette,
  IconQrcode,
  IconWebhook
} from '@tabler/icons-react'
import { IconLink } from '@tabler/icons-react'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { SectionCards } from '@/components/section-cards'
import { ChartAreaInteractive } from '@/components/chart-area-interactive'
import { DataTable } from '@/components/data-table'
import { api, type DailyPoint, type Order, type Stats } from '@/lib/api'
import { useQuery } from '@/hooks/use-query'

const quickLinks = [
  { label: 'Rekening', path: '/dashboard/accounts', icon: <IconBuildingBank /> },
  { label: 'QRIS merchant', path: '/dashboard/qris', icon: <IconQrcode /> },
  { label: 'PaymentLink', path: '/dashboard/payment-links', icon: <IconLink /> },
  { label: 'Branding checkout', path: '/dashboard/payment-page', icon: <IconPalette /> },
  { label: 'API Key', path: '/dashboard/api-keys', icon: <IconKey /> },
  { label: 'Webhook', path: '/dashboard/webhooks', icon: <IconWebhook /> },
  { label: 'Dokumentasi API', path: '/dashboard/api-docs', icon: <IconCode /> }
]

export function OverviewView() {
  const stats = useQuery<Stats>(() => api.stats(), [], 10000)
  const daily = useQuery<{ data: DailyPoint[] }>(() => api.daily(14), [], 60000)
  const orders = useQuery<{ data: Order[] }>(() => api.orders(50), [], 10000)

  return (
    <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6">
      <SectionCards stats={stats.data} />
      <div className="px-4 lg:px-6">
        <Card>
          <CardHeader>
            <CardTitle>Akses cepat</CardTitle>
            <CardDescription>Pengaturan pembayaran dan integrasi yang sering digunakan.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {quickLinks.map(link => (
                <Button
                  key={link.path}
                  asChild
                  variant="outline"
                  className="h-auto min-h-10 justify-start whitespace-normal px-3 py-2 text-left"
                >
                  <Link to={link.path}>
                    {link.icon}
                    <span>{link.label}</span>
                  </Link>
                </Button>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
      <div className="px-4 lg:px-6">
        <ChartAreaInteractive points={daily.data?.data ?? []} />
      </div>
      <div className="px-4 lg:px-6">
        <Card>
          <CardHeader>
            <CardTitle>Transaksi terbaru</CardTitle>
            <CardDescription>
              Status diperbarui otomatis. Tandai lunas setelah memastikan pembayaran diterima.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DataTable orders={orders.data?.data ?? null} onChanged={orders.refresh} />
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
