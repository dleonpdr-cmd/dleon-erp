'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { AppLanguageProvider, AppLanguageSelect, useAppLanguage } from '@/components/AppLanguage'
import type { AppLanguage } from '@/lib/app-language'
import type { OfficeKey } from '@/lib/office-language'

const NAV: { key: OfficeKey; href: string }[] = [
  { key: 'navDashboard',   href: '/' },
  { key: 'navOperations',  href: '/operations' },
  { key: 'navWorkflows',   href: '/workflow-templates' },
  { key: 'navCases',       href: '/cases' },
  { key: 'navWorkOrders',  href: '/work-orders' },
  { key: 'navEstimates',   href: '/estimativas' },
  { key: 'navCustomers',   href: '/customers' },
  { key: 'navVehicles',    href: '/vehicles' },
  { key: 'navTechnicians', href: '/technicians' },
  { key: 'navPrices',      href: '/precos' },
  { key: 'navCommissions', href: '/commissions' },
  { key: 'navPayments',    href: '/pagamentos' },
  { key: 'navUsers',       href: '/usuarios' },
]

function Shell({ children, userEmail }: { children: React.ReactNode; userEmail?: string }) {
  const pathname = usePathname()
  const { t } = useAppLanguage()

  return (
    <div style={{ minHeight: '100vh', background: '#0A0A0A', color: '#F0EEE9', fontFamily: 'system-ui' }}>
      {/* Top bar */}
      <div style={{ borderBottom: '1px solid #2A2A2A', padding: '16px 32px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Link href="/" style={{ color: '#FF6B00', fontSize: '18px', fontWeight: '600', textDecoration: 'none' }}>D&apos;LEON</Link>
          <span style={{ color: '#555', fontSize: '13px' }}>ERP</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <AppLanguageSelect />
          {userEmail && <span style={{ fontSize: '13px', color: '#555' }}>{userEmail}</span>}
        </div>
      </div>

      {/* Body */}
      <div style={{ display: 'grid', gridTemplateColumns: '200px 1fr', minHeight: 'calc(100vh - 57px)' }}>
        {/* Sidebar */}
        <div style={{ borderRight: '1px solid #2A2A2A', padding: '20px 0' }}>
          {NAV.map(item => {
            const active = item.href === '/' ? pathname === '/' : pathname.startsWith(item.href)
            return (
              <Link
                key={item.href}
                href={item.href}
                style={{
                  display: 'block',
                  padding: '8px 20px',
                  fontSize: '13px',
                  color: active ? '#FF6B00' : '#888',
                  background: active ? 'rgba(255,107,0,0.08)' : 'transparent',
                  borderRight: active ? '2px solid #FF6B00' : 'none',
                  textDecoration: 'none',
                }}
              >
                {t(item.key)}
              </Link>
            )
          })}
        </div>

        {/* Content */}
        <div style={{ padding: '28px 32px' }}>
          {children}
        </div>
      </div>
    </div>
  )
}

export default function AppShell({
  children,
  userEmail,
  language,
}: {
  children: React.ReactNode
  userEmail?: string
  /** Idioma da conta (lido no servidor). Sem ele, usa o cookie espelho. */
  language?: AppLanguage
}) {
  return (
    <AppLanguageProvider language={language}>
      <Shell userEmail={userEmail}>{children}</Shell>
    </AppLanguageProvider>
  )
}
