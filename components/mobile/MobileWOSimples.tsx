'use client'

import { useState, useTransition } from 'react'
import { useMobileLanguage } from './MobileLanguage'
import { useRouter } from 'next/navigation'
import { startRepair, finishRepair } from '@/app/api/work-orders/actions'
import type { WorkOrder } from '@/app/api/work-orders/actions'
import { WO_STATUS_COLOR } from '@/app/api/work-orders/constants'
import { estimateCopy } from '@/lib/estimate-language'
import { isSimpleQCReturnReason, simpleQCReturnReasonLabel } from '@/lib/simple-qc-return'

// ─── Props ────────────────────────────────────────────────────────────────────

type Props = {
  wo: WorkOrder
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function statusBadge(status: string, label: string) {
  const color = WO_STATUS_COLOR[status] ?? '#555'
  return (
    <span style={{
      display: 'inline-block',
      padding: '2px 10px',
      borderRadius: 99,
      fontSize: 12,
      fontWeight: 600,
      background: color + '22',
      color,
      border: `1px solid ${color}44`,
    }}>
      {label}
    </span>
  )
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function MobileWOSimples({ wo }: Props) {
  const { language, t, status } = useMobileLanguage()
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [localStatus, setLocalStatus] = useState(wo.status)

  const vehicle = wo.case?.vehicle
  const customer = wo.case?.customer
  const vehicleLabel = vehicle
    ? `${vehicle.year} ${vehicle.make} ${vehicle.model}${vehicle.plate ? ` · ${vehicle.plate}` : ''}`
    : '—'

  function handleStart() {
    setError(null)
    startTransition(async () => {
      const { error } = await startRepair(wo.id)
      if (error) { setError(error); return }
      setLocalStatus('in_progress')
      router.refresh()
    })
  }

  function handleFinish() {
    setError(null)
    startTransition(async () => {
      const { error } = await finishRepair(wo.id)
      if (error) { setError(error); return }
      // Após finalizar: simples sem QC → completed; simples com QC → waiting_qc
      setLocalStatus(wo.qc_required ? 'waiting_qc' : 'completed')
      router.refresh()
    })
  }

  // Determine action
  const canStart = localStatus === 'waiting' || localStatus === 'paused'
  const canFinish = localStatus === 'in_progress'
  const isDone = ['completed', 'waiting_qc', 'ready_to_invoice', 'invoiced'].includes(localStatus)
  const returnReason = wo.qc_required && (canFinish || localStatus === 'paused') &&
    wo.quality_check?.status === 'rejected' ? wo.quality_check.rejection_reason?.trim() : null
  const returnDetails = returnReason && wo.quality_check?.reviewed_at
    ? wo.events.find(event => event.event_type === 'returned_to_repair' &&
        event.payload?.motivo === returnReason &&
        Date.parse(event.payload.reviewed_at) === Date.parse(wo.quality_check!.reviewed_at!))?.payload
    : null
  const reasonCode = returnDetails?.reason_code
  const partLabels: string[] = Array.isArray(returnDetails?.parts)
    ? returnDetails.parts.filter((part: unknown): part is string => typeof part === 'string')
    : []

  return (
    <div style={{
      display: 'flex',
      flexDirection: 'column',
      gap: 0,
      minHeight: '100dvh',
      background: '#0D0D0D',
      color: '#E8E8E8',
      fontFamily: 'system-ui, -apple-system, sans-serif',
    }}>
      {/* Header */}
      <div style={{
        padding: '16px 20px 12px',
        borderBottom: '1px solid #1E1E1E',
        display: 'flex',
        alignItems: 'center',
        gap: 12,
      }}>
        <button
          onClick={() => router.back()}
          style={{
            background: 'none',
            border: 'none',
            color: '#FF6B00',
            fontSize: 22,
            cursor: 'pointer',
            padding: '0 4px',
            lineHeight: 1,
          }}
          aria-label={t('back')}
        >
          ‹
        </button>
        <div style={{ flex: 1 }}>
          <div style={{ fontSize: 11, color: '#666', letterSpacing: '0.08em', textTransform: 'uppercase' }}>
            {t('workOrder')}
          </div>
          <div style={{ fontSize: 18, fontWeight: 700, color: '#fff' }}>
            {wo.wo_number}
          </div>
        </div>
        {statusBadge(localStatus, status(localStatus))}
      </div>

      {/* Vehicle + Customer */}
      <div style={{ padding: '16px 20px', borderBottom: '1px solid #1E1E1E' }}>
        <div style={{ fontSize: 15, fontWeight: 600, color: '#fff', marginBottom: 4 }}>
          {vehicleLabel}
        </div>
        {customer && (
          <div style={{ fontSize: 13, color: '#888' }}>{customer.name}</div>
        )}
        {wo.case && (
          <div style={{ fontSize: 12, color: '#555', marginTop: 2 }}>
            {t('caseNumber')} #{wo.case.case_number}
          </div>
        )}
      </div>

      {/* Peças a reparar (sem valores) */}
      <section style={{ padding: '12px 20px', borderBottom: '1px solid #1E1E1E' }} data-testid="mobile-wo-parts">
        <div style={{ fontSize: 11, color: '#555', marginBottom: 6, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
          {t('repairParts')}
        </div>
        {wo.items.length === 0 ? (
          <div style={{ fontSize: 13, color: '#666' }}>{t('noPartsListed')}</div>
        ) : (
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: 6 }}>
            {wo.items.map(item => (
              <li key={item.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: 14, color: '#E8E8E8' }}>
                <span style={{ overflowWrap: 'anywhere' }}>{estimateCopy(language).part(item)}</span>
                <span style={{ color: '#888', whiteSpace: 'nowrap' }}>{item.dent_count} {item.dent_count === 1 ? t('dentOne') : t('dents')}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Mode badge */}
      <div style={{ padding: '10px 20px', borderBottom: '1px solid #1E1E1E' }}>
        <span style={{
          fontSize: 11,
          color: '#888',
          background: '#1A1A1A',
          borderRadius: 6,
          padding: '3px 8px',
          letterSpacing: '0.06em',
          textTransform: 'uppercase',
        }}>
          {t('simple')} · {t(wo.qc_required ? 'withQc' : 'withoutQc')}
        </span>
      </div>

      {returnReason && (
        <section style={{ margin: '16px 20px 4px', padding: '12px 14px', borderRadius: 10, border: '1px solid #854515', background: '#2A1B11' }}>
          <h2 style={{ margin: '0 0 8px', fontSize: 15, color: '#FFB680' }}>
            {status('qc_rejected')}
          </h2>
          {isSimpleQCReturnReason(reasonCode) && (
            <p style={{ margin: '0 0 8px', fontSize: 14, overflowWrap: 'anywhere' }}>
              {t('returnParts')}: {partLabels.length ? partLabels.join(', ') : t('returnWholeVehicle')}
            </p>
          )}
          <div style={{ fontSize: 12, color: '#D8A98D' }}>{t('returnReason')}</div>
          <p style={{ margin: '4px 0 0', fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            {isSimpleQCReturnReason(reasonCode) ? simpleQCReturnReasonLabel(reasonCode, language) : returnReason}
          </p>
          {isSimpleQCReturnReason(reasonCode) && typeof returnDetails.note === 'string' && (
            <p style={{ margin: '8px 0 0', fontSize: 14, lineHeight: 1.5, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
              {returnDetails.note}
            </p>
          )}
        </section>
      )}

      {/* Notes */}
      {wo.notes && (
        <div style={{ padding: '12px 20px', borderBottom: '1px solid #1E1E1E' }}>
          <div style={{ fontSize: 11, color: '#555', marginBottom: 4, textTransform: 'uppercase', letterSpacing: '0.08em' }}>
            {t('notes')}
          </div>
          <div style={{ fontSize: 14, color: '#AAA', lineHeight: 1.5 }}>{wo.notes}</div>
        </div>
      )}

      {/* Spacer */}
      <div style={{ flex: 1 }} />

      {/* Error */}
      {error && (
        <div style={{
          margin: '0 20px 12px',
          padding: '10px 14px',
          background: '#2A1010',
          border: '1px solid #5A2020',
          borderRadius: 10,
          color: '#E24B4A',
          fontSize: 13,
        }}>
          {language === 'pt' ? error : t('repairError')}
        </div>
      )}

      {/* Actions */}
      <div style={{ padding: '16px 20px 32px', display: 'flex', flexDirection: 'column', gap: 10 }}>
        {canStart && (
          <button
            onClick={handleStart}
            disabled={isPending}
            style={{
              width: '100%',
              padding: '18px',
              borderRadius: 14,
              background: isPending ? '#1A1A1A' : '#FF6B00',
              color: isPending ? '#555' : '#fff',
              fontSize: 17,
              fontWeight: 700,
              border: 'none',
              cursor: isPending ? 'not-allowed' : 'pointer',
              letterSpacing: '0.02em',
              transition: 'background 0.15s',
            }}
          >
            {isPending ? t('working') : '▶ ' + t('start')}
          </button>
        )}

        {canFinish && (
          <button
            onClick={handleFinish}
            disabled={isPending}
            style={{
              width: '100%',
              padding: '18px',
              borderRadius: 14,
              background: isPending ? '#1A1A1A' : '#1D9E75',
              color: isPending ? '#555' : '#fff',
              fontSize: 17,
              fontWeight: 700,
              border: 'none',
              cursor: isPending ? 'not-allowed' : 'pointer',
              letterSpacing: '0.02em',
              transition: 'background 0.15s',
            }}
          >
            {isPending ? t('working') : '✓ ' + t(returnReason ? 'resendForInspection' : 'finish')}
          </button>
        )}

        {isDone && (
          <div style={{
            textAlign: 'center',
            padding: '18px',
            color: localStatus === 'waiting_qc' ? '#7F77DD' : '#1D9E75',
            fontSize: 15,
            fontWeight: 600,
          }}>
            {localStatus === 'waiting_qc'
              ? '⏳ ' + status('waiting_qc')
              : '✓ ' + t('repairDone')}
          </div>
        )}
      </div>
    </div>
  )
}
