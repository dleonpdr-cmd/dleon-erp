import Link from 'next/link'
import type { CurrentTechnicianContext } from '@/app/api/roles/actions'
import type { SimpleWOQueueItem } from '@/app/api/work-orders/actions'
import { WO_STATUS_COLOR, WO_STATUS_LABEL } from '@/app/api/work-orders/constants'

// ─── Props ────────────────────────────────────────────────────────────────────

type Props = {
  ctx: CurrentTechnicianContext
  queue: SimpleWOQueueItem[]
}

// ─── Status dot ───────────────────────────────────────────────────────────────

function StatusDot({ status }: { status: string }) {
  const color = WO_STATUS_COLOR[status] ?? '#555'
  return (
    <span style={{
      display: 'inline-block',
      width: 8,
      height: 8,
      borderRadius: '50%',
      background: color,
      flexShrink: 0,
      marginTop: 6,
    }} />
  )
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function MobileHomeSimples({ ctx, queue }: Props) {
  const inProgress = queue.filter(w => w.status === 'in_progress')
  const waiting    = queue.filter(w => w.status === 'waiting')
  const paused     = queue.filter(w => w.status === 'paused')
  const waitingQC  = queue.filter(w => w.status === 'waiting_qc')

  const sections = [
    { label: 'Em andamento', items: inProgress, accent: '#FF6B00' },
    { label: 'Pausado',      items: paused,     accent: '#FFB800' },
    { label: 'Na fila',      items: waiting,    accent: '#888' },
    { label: 'Aguardando conferência', items: waitingQC, accent: '#7F77DD' },
  ].filter(s => s.items.length > 0)

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      minHeight: '100dvh',
      background: '#0D0D0D',
      color: '#E8E8E8',
      fontFamily: 'system-ui, -apple-system, sans-serif',
    }}>
      {/* Header */}
      <div style={{
        padding: '20px 20px 14px',
        borderBottom: '1px solid #1E1E1E',
      }}>
        <div style={{ fontSize: 11, color: '#555', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 2 }}>
          {ctx.operationName}
        </div>
        <div style={{ fontSize: 20, fontWeight: 700, color: '#fff' }}>
          {ctx.technicianName}
        </div>
        <div style={{ fontSize: 12, color: '#666', marginTop: 2 }}>Modo Simples</div>
      </div>

      {/* Queue */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 0' }}>
        {queue.length === 0 && (
          <div style={{ padding: '40px 20px', textAlign: 'center', color: '#444', fontSize: 14 }}>
            Nenhuma OS em aberto
          </div>
        )}

        {sections.map(section => (
          <div key={section.label} style={{ marginBottom: 20 }}>
            <div style={{
              padding: '6px 20px',
              fontSize: 11,
              fontWeight: 600,
              color: section.accent,
              textTransform: 'uppercase',
              letterSpacing: '0.08em',
            }}>
              {section.label} · {section.items.length}
            </div>

            {section.items.map(wo => {
              const vehicleLabel = `${wo.vehicle_year} ${wo.vehicle_make} ${wo.vehicle_model}${wo.vehicle_plate ? ` · ${wo.vehicle_plate}` : ''}`
              return (
                <Link
                  key={wo.id}
                  href={`/mobile/os/${wo.id}`}
                  style={{ textDecoration: 'none' }}
                >
                  <div style={{
                    display: 'flex',
                    gap: 12,
                    alignItems: 'flex-start',
                    padding: '14px 20px',
                    borderBottom: '1px solid #161616',
                  }}>
                    <StatusDot status={wo.status} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                        <span style={{ fontSize: 14, fontWeight: 700, color: '#fff' }}>{wo.wo_number}</span>
                        <span style={{
                          fontSize: 10,
                          color: WO_STATUS_COLOR[wo.status] ?? '#555',
                          background: (WO_STATUS_COLOR[wo.status] ?? '#555') + '1A',
                          borderRadius: 6,
                          padding: '2px 7px',
                          flexShrink: 0,
                        }}>
                          {WO_STATUS_LABEL[wo.status] ?? wo.status}
                        </span>
                      </div>
                      <div style={{ fontSize: 13, color: '#CCC', marginTop: 2 }}>{vehicleLabel}</div>
                      <div style={{ fontSize: 12, color: '#666', marginTop: 1 }}>{wo.customer_name}</div>
                    </div>
                    <div style={{ color: '#333', fontSize: 18, alignSelf: 'center', flexShrink: 0 }}>›</div>
                  </div>
                </Link>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
