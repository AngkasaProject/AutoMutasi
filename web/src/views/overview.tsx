import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { SectionCards } from '@/components/section-cards'
import { ChartAreaInteractive } from '@/components/chart-area-interactive'
import { DataTable } from '@/components/data-table'
import { api, type DailyPoint, type Order, type Stats } from '@/lib/api'
import { useQuery } from '@/hooks/use-query'

export function OverviewView() {
  const stats = useQuery<Stats>(() => api.stats(), [], 10000)
  const daily = useQuery<{ data: DailyPoint[] }>(() => api.daily(14), [], 60000)
  const orders = useQuery<{ data: Order[] }>(() => api.orders(50), [], 10000)

  return (
    <div className="flex flex-col gap-4 py-4 md:gap-6 md:py-6">
      <SectionCards stats={stats.data} />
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
