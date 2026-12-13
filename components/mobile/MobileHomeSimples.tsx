'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useMobileLanguage } from './MobileLanguage'
import type { CurrentTechnicianContext } from '@/app/api/roles/actions'
import type { SimpleWOQueueItem } from '@/app/api/work-orders/actions'
import { WO_STATUS_COLOR } from '@/app/api/work-orders/constants'

// ─── Props ────────────────────────────────────────────────────────────────────

type Props = {
  ctx: CurrentTechnicianContext
  queue: SimpleWOQueueItem[]
  /** Técnico com permissão de avaliação individual nesta operação (calculado no servidor) */
  canCreateEstimate?: boolean
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Normaliza placa para comparação: minúsculas, sem espaços nem hífens */
function normalizePlate(value: string): string {
  return value.toLowerCase().replace(/[\s-]/g, '')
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

export default function MobileHomeSimples({ ctx, queue, canCreateEstimate = false }: Props) {
  const { t, status } = useMobileLanguage()
  const [query, setQuery] = useState('')

  const normalizedQuery = normalizePlate(query)

  // Filtrar por placa quando há query; senão exibir tudo
  const filtered = normalizedQuery
    ? queue.filter(wo => normalizePlate(wo.vehicle_plate).includes(normalizedQuery))
    : queue

  // Seções (somente quando não há busca ativa)
  const inProgress = filtered.filter(w => w.status === 'in_progress')
  const waiting    = filtered.filter(w => w.status === 'waiting')
  const paused     = filtered.filter(w => w.status === 'paused')
  const waitingQC  = filtered.filter(w => w.status === 'waiting_qc')

  const sections = normalizedQuery
    ? [{ label: t('results'), items: filtered, accent: '#7F77DD' }]
    : [
        { label: status('in_progress'), items: inProgress, accent: '#FF6B00' },
        { label: status('paused'),      items: paused,     accent: '#FFB800' },
        { label: t('queued'),      items: waiting,    accent: '#888' },
        { label: status('waiting_qc'), items: waitingQC, accent: '#7F77DD' },
      ]

  const activeSections = sections.filter(s => s.items.length > 0)

  // Estados de vazio
  const queueEmpty  = queue.length === 0
  const noResults   = !queueEmpty && normalizedQuery !== '' && filtered.length === 0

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
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: 4 }}>
          <div style={{ fontSize: 12, color: '#888' }}>{t('simple')}</div>
          <Link href="/mobile/profile" style={{ color: '#FF8B40', padding: '8px 0', fontSize: 13 }}>{t('profile')}</Link>
        </div>
      </div>

      {canCreateEstimate && (
        <div style={{ padding: '12px 20px 0' }}>
          <Link
            href="/mobile/estimativa/nova"
            style={{ display: 'block', textAlign: 'center', background: '#FF6B00', color: '#fff', borderRadius: 10, padding: '13px', fontSize: 15, fontWeight: 600, textDecoration: 'none', minHeight: 20 }}
          >
            + {t('newEvaluation')}
          </Link>
        </div>
      )}

      {/* Busca por placa */}
      <div style={{ padding: '12px 20px', borderBottom: '1px solid #1A1A1A' }}>
        <div style={{ position: 'relative' }}>
          <input
            type="text"
            inputMode="text"
            autoCapitalize="characters"
            placeholder={t('search')}
            value={query}
            onChange={e => setQuery(e.target.value)}
            style={{
              width: '100%',
              boxSizing: 'border-box',
              background: '#161616',
              border: '1px solid #2A2A2A',
              borderRadius: 10,
              padding: '10px 36px 10px 14px',
              fontSize: 15,
              color: '#E8E8E8',
              outline: 'none',
              WebkitAppearance: 'none',
            }}
          />
          {query && (
            <button
              onClick={() => setQuery('')}
              aria-label={t('clearSearch')}
              style={{
                position: 'absolute',
                right: 10,
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                color: '#555',
                fontSize: 18,
                cursor: 'pointer',
                padding: '4px 6px',
                lineHeight: 1,
              }}
            >×</button>
          )}
        </div>
      </div>

      {/* Queue */}
      <div style={{ flex: 1, overflowY: 'auto', padding: '12px 0' }}>

        {/* Fila vazia (nenhuma OS atribuída) */}
        {queueEmpty && (
          <div style={{ padding: '40px 20px', textAlign: 'center', color: '#444', fontSize: 14 }}>
            {t('empty')}
          </div>
        )}

        {/* Busca sem resultado */}
        {noResults && (
          <div style={{ padding: '40px 20px', textAlign: 'center', color: '#444', fontSize: 14 }}>
            {t('noResults')} "{query.trim()}"
          </div>
        )}

        {activeSections.map(section => (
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
                          {status(wo.status)}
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
