import * as React from 'react'
import { IconLayoutSidebar } from '@tabler/icons-react'

import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet'

type SidebarContextValue = {
  open: boolean
  setOpen: (open: boolean) => void
  mobileOpen: boolean
  setMobileOpen: (open: boolean) => void
}

const SidebarContext = React.createContext<SidebarContextValue | null>(null)

function useSidebar() {
  const context = React.useContext(SidebarContext)
  if (!context) throw new Error('useSidebar must be used inside SidebarProvider')
  return context
}

function SidebarProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(() => window.localStorage.getItem('qris-sidebar') !== 'collapsed')
  const [mobileOpen, setMobileOpen] = React.useState(false)

  const updateOpen = React.useCallback((next: boolean) => {
    setOpen(next)
    window.localStorage.setItem('qris-sidebar', next ? 'expanded' : 'collapsed')
  }, [])

  const value = React.useMemo(
    () => ({ open, setOpen: updateOpen, mobileOpen, setMobileOpen }),
    [open, updateOpen, mobileOpen]
  )

  return (
    <SidebarContext.Provider value={value}>
      <div
        data-slot="sidebar-wrapper"
        data-state={open ? 'expanded' : 'collapsed'}
        className="group/sidebar-wrapper flex h-svh w-full overflow-hidden"
      >
        {children}
      </div>
    </SidebarContext.Provider>
  )
}

function Sidebar({ children }: { children: React.ReactNode }) {
  const { open, mobileOpen, setMobileOpen } = useSidebar()
  return (
    <>
      <aside
        data-slot="sidebar"
        data-state={open ? 'expanded' : 'collapsed'}
        className={cn(
          'bg-sidebar text-sidebar-foreground hidden h-svh shrink-0 border-r transition-[width] duration-200 md:flex md:flex-col',
          open ? 'w-72' : 'w-16'
        )}
      >
        {children}
      </aside>
      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="bg-sidebar p-0 md:hidden">
          <SheetTitle className="sr-only">Navigasi utama</SheetTitle>
          <div className="flex h-full flex-col">{children}</div>
        </SheetContent>
      </Sheet>
    </>
  )
}

function SidebarInset({ className, ...props }: React.ComponentProps<'main'>) {
  return (
    <main
      data-slot="sidebar-inset"
      className={cn('bg-background relative flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto', className)}
      {...props}
    />
  )
}

function SidebarTrigger({ className, ...props }: React.ComponentProps<typeof Button>) {
  const { open, setOpen, setMobileOpen } = useSidebar()
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={open ? 'Ciutkan navigasi' : 'Bentangkan navigasi'}
      className={cn('size-8 md:flex', className)}
      onClick={() => {
        if (window.matchMedia('(min-width: 768px)').matches) setOpen(!open)
        else setMobileOpen(true)
      }}
      {...props}
    >
      <IconLayoutSidebar />
    </Button>
  )
}

function SidebarHeader({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex flex-col gap-2 p-3', className)} {...props} />
}

function SidebarContent({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      className={cn('flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-3', className)}
      {...props}
    />
  )
}

function SidebarFooter({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('mt-auto flex flex-col gap-2 p-3', className)} {...props} />
}

function SidebarGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return <div className={cn('flex w-full flex-col gap-1', className)} {...props} />
}

function SidebarGroupLabel({ className, ...props }: React.ComponentProps<'div'>) {
  const { open, mobileOpen } = useSidebar()
  if (!open && !mobileOpen) return null
  return (
    <div
      className={cn('text-muted-foreground px-2 pt-2 pb-1 text-xs font-medium', className)}
      {...props}
    />
  )
}

function SidebarMenu({ className, ...props }: React.ComponentProps<'ul'>) {
  return <ul className={cn('flex w-full flex-col gap-0.5', className)} {...props} />
}

function SidebarMenuItem({ className, ...props }: React.ComponentProps<'li'>) {
  return <li className={cn('relative', className)} {...props} />
}

function SidebarMenuButton({
  className,
  isActive,
  tooltip,
  children,
  ...props
}: React.ComponentProps<'button'> & { isActive?: boolean; tooltip?: string }) {
  const { open, mobileOpen } = useSidebar()
  const expanded = open || mobileOpen
  return (
    <button
      type="button"
      data-active={isActive}
      title={tooltip}
      aria-current={isActive ? 'page' : undefined}
      className={cn(
        'hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-ring/50 flex h-9 w-full items-center gap-2 overflow-hidden rounded-md px-2 text-sm font-medium transition-colors focus-visible:ring-[3px] focus-visible:outline-none data-[active=true]:bg-sidebar-accent data-[active=true]:text-sidebar-accent-foreground',
        !expanded && 'justify-center px-0',
        className
      )}
      {...props}
    >
      {children}
    </button>
  )
}

export {
  SidebarProvider,
  Sidebar,
  SidebarInset,
  SidebarTrigger,
  SidebarHeader,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
  useSidebar
}
