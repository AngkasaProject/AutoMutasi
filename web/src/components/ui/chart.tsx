import * as React from 'react'
import { cn } from '@/lib/utils'

type ChartConfig = Record<string, { label: string; color?: string }>

const ChartContext = React.createContext<{ config: ChartConfig } | null>(null)

function useChart() {
  const context = React.useContext(ChartContext)
  if (!context) throw new Error('useChart must be used inside ChartContainer')
  return context
}

function ChartContainer({
  config,
  className,
  children,
  ...props
}: React.ComponentProps<'div'> & { config: ChartConfig }) {
  return (
    <ChartContext.Provider value={{ config }}>
      <div
        data-slot="chart"
        className={cn(
          'aspect-video w-full text-xs [&_.recharts-cartesian-axis-tick_text]:fill-muted-foreground [&_.recharts-cartesian-grid_line]:stroke-border [&_.recharts-curve.recharts-tooltip-cursor]:stroke-border [&_.recharts-layer]:outline-hidden',
          className
        )}
        {...props}
      >
        {children}
      </div>
    </ChartContext.Provider>
  )
}

function ChartTooltipContent({
  active,
  payload,
  label
}: {
  active?: boolean
  payload?: Array<{ dataKey?: string | number; value?: number; color?: string }>
  label?: string
}) {
  const { config } = useChart()
  if (!active || !payload?.length) return null
  return (
    <div className="bg-popover text-popover-foreground grid min-w-[9rem] gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs shadow-xl">
      {label ? <div className="font-medium">{label}</div> : null}
      {payload.map(item => {
        const key = String(item.dataKey ?? '')
        return (
          <div key={key} className="flex items-center justify-between gap-3">
            <span className="text-muted-foreground flex items-center gap-1.5">
              <span
                className="size-2 rounded-xs"
                style={{ backgroundColor: item.color ?? `var(--color-${key})` }}
              />
              {config[key]?.label ?? key}
            </span>
            <span className="text-foreground font-mono font-medium tabular-nums">
              {typeof item.value === 'number' ? item.value.toLocaleString('id-ID') : item.value}
            </span>
          </div>
        )
      })}
    </div>
  )
}

export { ChartContainer, ChartTooltipContent, useChart, type ChartConfig }
