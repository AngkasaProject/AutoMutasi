import { useMemo } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip
} from 'recharts'
import { IconChartArea } from '@tabler/icons-react'

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { type DailyPoint } from '@/lib/api'

const chartConfig = {
  total: { label: 'Total order', color: 'var(--chart-1)' },
  paid: { label: 'Lunas', color: 'var(--chart-2)' }
} satisfies ChartConfig

function formatDay(day: string) {
  return new Date(day).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' })
}

export function ChartAreaInteractive({ points }: { points: DailyPoint[] }) {
  const chartData = useMemo(
    () => points.map(p => ({ date: formatDay(p.day), total: p.total, paid: p.paid })),
    [points]
  )

  return (
    <Card>
      <CardHeader>
        <CardTitle>Grafik transaksi</CardTitle>
        <CardDescription>Jumlah order dan lunas per hari pada lingkungan aktif</CardDescription>
      </CardHeader>
      <CardContent>
        {chartData.length === 0 ? (
          <div className="text-muted-foreground flex h-[240px] flex-col items-center justify-center gap-2 text-sm">
            <IconChartArea className="size-5" />
            Belum ada data transaksi
          </div>
        ) : (
          <ChartContainer config={chartConfig} className="h-[240px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={chartData} margin={{ left: 4, right: 12, top: 4 }}>
                <defs>
                  <linearGradient id="fillTotal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-total)" stopOpacity={0.6} />
                    <stop offset="100%" stopColor="var(--color-total)" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="fillPaid" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--color-paid)" stopOpacity={0.6} />
                    <stop offset="100%" stopColor="var(--color-paid)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} strokeDasharray="3 3" />
                <XAxis dataKey="date" tickLine={false} axisLine={false} tickMargin={8} fontSize={11} />
                <YAxis tickLine={false} axisLine={false} tickMargin={8} fontSize={11} width={32} />
                <Tooltip content={<ChartTooltipContent />} />
                <Area type="monotone" dataKey="total" stroke="var(--color-total)" fill="url(#fillTotal)" strokeWidth={2} />
                <Area type="monotone" dataKey="paid" stroke="var(--color-paid)" fill="url(#fillPaid)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </ChartContainer>
        )}
      </CardContent>
    </Card>
  )
}
