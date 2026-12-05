import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { type Stats } from '@/lib/api'
import { IconReceipt2, IconClockHour4, IconCircleCheck } from '@tabler/icons-react'

export function SectionCards({ stats }: { stats: Stats | null }) {
  const value = stats ?? { total: 0, pending: 0, paid: 0, paid_amount: 0 }
  const cards = [
    {
      title: 'Total transaksi',
      value: value.total,
      icon: <IconReceipt2 />,
      description: 'Semua order pada lingkungan aktif'
    },
    {
      title: 'Menunggu pembayaran',
      value: value.pending,
      icon: <IconClockHour4 />,
      description: 'Order belum dibayar'
    },
    {
      title: 'Lunas',
      value: value.paid,
      icon: <IconCircleCheck />,
      description: 'Order terkonfirmasi dibayar'
    }
  ]

  return (
    <div className="@container/main grid gap-4 px-4 pt-4 lg:px-6 md:grid-cols-3">
      {cards.map(card => (
        <Card key={card.title} className="@container/card">
          <CardHeader className="relative">
            <CardDescription className="text-xs">{card.title}</CardDescription>
            <CardTitle className="@[200px]/card:text-xl text-2xl font-semibold tabular-nums">
              {card.value.toLocaleString('id-ID')}
            </CardTitle>
            <div className="text-muted-foreground absolute right-4 top-4">
              <span className="size-4">{card.icon}</span>
            </div>
          </CardHeader>
          <CardContent>
            <p className="text-muted-foreground text-xs">{card.description}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
