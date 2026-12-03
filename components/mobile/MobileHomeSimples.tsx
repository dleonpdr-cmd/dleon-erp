'use client'

import { useState } from 'react'
import Link from 'next/link'
import type { CurrentTechnicianContext } from '@/app/api/roles/actions'
import type { SimpleWOQueueItem } from '@/app/api/work-orders/actions'
import { WO_STATUS_COLOR, WO_STATUS_LABEL } from '@/app/api/work-orders/constants'

// ─── Props ────────────────────────────────────────────────────────────────────

type Props = {
  ctx: CurrentTechnicianContext
  queue: SimpleWOQueueItem[]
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

export default function MobileHomeSimples({ ctx, queue }: Props) {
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
    ? [{ label: 'Resultado', items: filtered, accent: '#7F77DD' }]
    : [
        { label: 'Em andamento', items: inProgress, accent: '#FF6B00' },
        { label: 'Pausado',      items: paused,     accent: '#FFB800' },
        { label: 'Na fila',      items: waiting,    accent: '#888' },
        { label: 'Aguardando conferência', items: waitingQC, accent: '#7F77DD' },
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
        <div style={{ fontSize: 12, color: '#666', marginTop: 2 }}>Modo Simples</div>
      </div>

      {/* Busca por placa */}
      <div style={{ padding: '12px 20px', borderBottom: '1px solid #1A1A1A' }}>
        <div style={{ position: 'relative' }}>
          <input
            type="text"
            inputMode="text"
            autoCapitalize="characters"
            placeholder="Buscar por placa…"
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
              aria-label="Limpar busca"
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
            Nenhuma OS em aberto
          </div>
        )}

        {/* Busca sem resultado */}
        {noResults && (
          <div style={{ padding: '40px 20px', textAlign: 'center', color: '#444', fontSize: 14 }}>
            Nenhuma OS com placa "{query.trim()}"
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
