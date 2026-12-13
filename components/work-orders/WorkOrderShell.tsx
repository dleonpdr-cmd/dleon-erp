'use client'
// WorkOrderShell v2
import { useState, useTransition, useEffect } from 'react'
import type { WorkOrder } from '@/app/api/work-orders/actions'
import {
  startRepair,
  pauseRepair,
  finishRepair,
  returnToRepair,
  markReadyToInvoice,
  updateItemStatus,
  submitQC,
  addTechnician,
  approveSimpleQC,
  rejectSimpleQC,
} from '@/app/api/work-orders/actions'
import {
  WO_STATUS_COLOR,
  ITEM_STATUS_COLOR,
  PAUSE_REASON_LABEL, QC_CHECKS,
  getNextAction, formatWorkedTime,
} from '@/app/api/work-orders/constants'
import { useAppLanguage } from '@/components/AppLanguage'
import {
  isSimpleQCReturnReason, simpleQCReturnNoteLimit, simpleQCReturnReasonLabel,
  simpleQCReturnReasons, type SimpleQCReturnReason,
} from '@/lib/simple-qc-return'

// ─── Styles ───────────────────────────────────────────────────────────────────

const card: React.CSSProperties = {
  background: '#141414', border: '1px solid #2A2A2A',
  borderRadius: '10px', padding: '20px', marginBottom: '16px',
}
const input: React.CSSProperties = {
  height: '36px', background: '#1A1A1A', border: '1px solid #2A2A2A',
  borderRadius: '6px', color: '#F0EEE9', fontSize: '12px',
  padding: '0 10px', outline: 'none', width: '100%',
}
const btn = (bg: string, color = '#fff'): React.CSSProperties => ({
  height: '36px', padding: '0 16px', background: bg, border: 'none',
  borderRadius: '6px', color, cursor: 'pointer', fontSize: '12px',
  fontWeight: '500', whiteSpace: 'nowrap' as const,
})

// ─── Props ────────────────────────────────────────────────────────────────────

type Props = {
  workOrder: WorkOrder
  technicians: { id: string; name: string }[]
  /** Administrador ativo (calculado no servidor). Só controla a visibilidade dos botões. */
  canReview?: boolean
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function WorkOrderShell({ workOrder: initial, technicians, canReview = false }: Props) {
  const [wo, setWo]         = useState<WorkOrder>(initial)
  // Peça criada sem preço (OS sem orçamento): mostrar "A definir"; zero informado continua ¥0
  const priceTbd = (partId: string) =>
    Array.isArray(wo.items_snapshot) && wo.items_snapshot.some((s: any) => s?.price_tbd === true && s.part_id === partId)
  const { language, t, status, itemStatus, pauseReason: pauseReasonLabel, qcCheck, event, error: translateError, dateTime, time } = useAppLanguage()
  const [msg, setMsg]       = useState<{ text: string; error: boolean } | null>(null)
  const [pending, startT]   = useTransition()
  const [pauseModal, setPauseModal] = useState(false)
  const [pauseReason, setPauseReason] = useState('lunch')
  const [pauseNotes, setPauseNotes]   = useState('')
  const [qcMode, setQcMode]   = useState(false)
  const [qcItems, setQcItems] = useState<Record<string, { result: string; notes: string }>>(
    Object.fromEntries(QC_CHECKS.map(c => [c.key, { result: 'pending', notes: '' }]))
  )
  const [qcNotes, setQcNotes]           = useState('')
  const [qcRejReason, setQcRejReason]   = useState('')
  const [addTechModal, setAddTechModal] = useState(false)
  const [selectedTech, setSelectedTech] = useState('')
  // Simple QC
  const [simpleQcRejectModal, setSimpleQcRejectModal] = useState(false)
  const [returnReason, setReturnReason] = useState<SimpleQCReturnReason | ''>('')
  const [returnNote, setReturnNote] = useState('')
  const [returnItems, setReturnItems] = useState<string[]>([])

  function closeReturn() {
    setSimpleQcRejectModal(false)
    setReturnReason('')
    setReturnNote('')
    setReturnItems([])
  }

  const nextAction = getNextAction(wo)
  const activePause = wo.pauses.find(p => !p.ended_at)

  // Compute worked time (client-only to avoid hydration mismatch)
  const [workedMin, setWorkedMin] = useState(0)
  useEffect(() => {
    const compute = () => {
      if (!wo.started_at) return 0
      const end = wo.finished_at ? new Date(wo.finished_at) : new Date()
      const total = (end.getTime() - new Date(wo.started_at).getTime()) / 60000
      const paused = wo.pauses.reduce((acc, p) => {
        const ps = new Date(p.started_at).getTime()
        const pe = p.ended_at ? new Date(p.ended_at).getTime() : Date.now()
        return acc + (pe - ps) / 60000
      }, 0)
      return Math.max(0, Math.round(total - paused))
    }
    setWorkedMin(compute())
    if (wo.status === 'in_progress') {
      const t = setInterval(() => setWorkedMin(compute()), 30000)
      return () => clearInterval(t)
    }
  }, [wo.started_at, wo.finished_at, wo.pauses, wo.status])

  function act(fn: () => Promise<void>) {
    startT(async () => {
      await fn()
    })
  }

  function flash(text: string) { setMsg({ text, error: false }); setTimeout(() => setMsg(null), 4000) }
  // Texto do erro vem do servidor em português; traduz os conhecidos e mantém os demais.
  function flashError(serverMessage: string) {
    setMsg({ text: t('errorPrefix') + translateError(serverMessage), error: true })
    setTimeout(() => setMsg(null), 4000)
  }

  // ── Actions ──────────────────────────────────────────────────────────────────

  function handleStart() {
    act(async () => {
      const r = await startRepair(wo.id)
      if (r.error) flashError(r.error)
      else {
        setWo(prev => ({ ...prev, status: 'in_progress', started_at: prev.started_at ?? new Date().toISOString() }))
        flash(t('flashStarted'))
      }
    })
  }

  function handlePause() {
    act(async () => {
      const r = await pauseRepair(wo.id, pauseReason, pauseNotes || undefined)
      if (r.error) flashError(r.error)
      else {
        setPauseModal(false)
        setWo(prev => ({
          ...prev, status: 'paused',
          pauses: [...prev.pauses, { id: crypto.randomUUID(), reason: pauseReason, reason_notes: pauseNotes || null, started_at: new Date().toISOString(), ended_at: null }],
        }))
        flash(t('flashPaused'))
      }
    })
  }

  function handleResume() {
    act(async () => {
      const r = await startRepair(wo.id)
      if (r.error) flashError(r.error)
      else {
        setWo(prev => ({
          ...prev, status: 'in_progress',
          pauses: prev.pauses.map(p => !p.ended_at ? { ...p, ended_at: new Date().toISOString() } : p),
        }))
        flash(t('flashResumed'))
      }
    })
  }

  function handleFinish() {
    act(async () => {
      const r = await finishRepair(wo.id)
      if (r.error) flashError(r.error)
      else {
        const isSimpleNoQc = wo.tracking_mode === 'simple' && !wo.qc_required
        const nextStatus = isSimpleNoQc ? 'completed' : 'waiting_qc'
        setWo(prev => ({ ...prev, status: nextStatus as any, finished_at: new Date().toISOString() }))
        flash(isSimpleNoQc ? t('flashDone') : t('flashWaitingQc'))
      }
    })
  }

  function handleApproveSimpleQC() {
    act(async () => {
      const r = await approveSimpleQC(wo.id)
      if (r.error) flashError(r.error)
      else {
        setWo(prev => ({ ...prev, status: 'completed', qc_approved_at: new Date().toISOString() }))
        flash(t('flashApproved'))
      }
    })
  }

  function handleRejectSimpleQC() {
    if (!returnReason || (returnReason === 'other' && !returnNote.trim())) return
    act(async () => {
      const r = await rejectSimpleQC(wo.id, { reason: returnReason, itemIds: returnItems, note: returnNote })
      if (r.error) flashError(r.error)
      else {
        setWo(prev => ({ ...prev, status: 'in_progress', finished_at: null }))
        closeReturn()
        flash(t('flashReturned'))
      }
    })
  }

  function handleReturnToRepair() {
    act(async () => {
      const r = await returnToRepair(wo.id)
      if (r.error) flashError(r.error)
      else { setWo(prev => ({ ...prev, status: 'in_progress', finished_at: null })); flash(t('flashBackToRepair')) }
    })
  }

  function handleReadyToInvoice() {
    act(async () => {
      const r = await markReadyToInvoice(wo.id)
      if (r.error) flashError(r.error)
      else { setWo(prev => ({ ...prev, status: 'ready_to_invoice' })); flash(t('flashReady')) }
    })
  }

  function handleItemStatus(itemId: string, status: 'pending' | 'in_progress' | 'completed' | 'issue') {
    act(async () => {
      const r = await updateItemStatus(itemId, wo.id, status)
      if (r.error) flashError(r.error)
      else setWo(prev => ({
        ...prev,
        items: prev.items.map(i => i.id === itemId ? { ...i, status, completed_at: status === 'completed' ? new Date().toISOString() : null } : i),
      }))
    })
  }

  function handleSubmitQC(approved: boolean) {
    if (!wo.quality_check) return
    act(async () => {
      const items = QC_CHECKS.map(c => ({ check_key: c.key, result: qcItems[c.key]?.result ?? 'pending', notes: qcItems[c.key]?.notes || undefined }))
      const r = await submitQC(wo.id, wo.quality_check!.id, items, approved, qcRejReason || undefined, qcNotes || undefined)
      if (r.error) flashError(r.error)
      else {
        setQcMode(false)
        setWo(prev => ({ ...prev, status: approved ? 'completed' : 'qc_rejected', qc_approved_at: approved ? new Date().toISOString() : null }))
        flash(approved ? t('flashQcApproved') : t('flashQcRejected'))
      }
    })
  }

  function handleAddTech() {
    if (!selectedTech) return
    act(async () => {
      const r = await addTechnician(wo.id, selectedTech)
      if (r.error) flashError(r.error)
      else {
        setAddTechModal(false)
        const tech = technicians.find(t => t.id === selectedTech)
        setWo(prev => ({
          ...prev,
          technicians: [...prev.technicians, { id: crypto.randomUUID(), work_order_id: wo.id, technician_id: selectedTech, role: 'assistant', added_at: new Date().toISOString(), removed_at: null, technicians: tech ? { id: selectedTech, name: tech.name, role: null } : null }],
        }))
        flash(t('flashTechAdded', { name: tech?.name ?? '' }))
      }
    })
  }

  // ─── Render ──────────────────────────────────────────────────────────────────

  const conferenceWaived = wo.tracking_mode === 'simple' && wo.qc_required === false
  const approvalRecorded = Boolean(wo.qc_approved_at) &&
    ['completed', 'ready_to_invoice', 'invoiced'].includes(wo.status)
  const conferenceStatus = approvalRecorded ? 'approved' : wo.quality_check?.status

  return (
    <div>
      {/* Msg flash */}
      {msg && (
        <div style={{ padding: '8px 14px', marginBottom: '16px', borderRadius: '6px', fontSize: '12px', background: msg.error ? 'rgba(226,75,74,0.1)' : 'rgba(29,158,117,0.1)', border: `1px solid ${msg.error ? '#E24B4A' : '#1D9E75'}`, color: msg.error ? '#F09595' : '#1D9E75' }}>
          {msg.text}
        </div>
      )}

      {/* Próxima ação */}
      {!['cancelled', 'ready_to_invoice', 'invoiced'].includes(wo.status) && (
        <div style={{ ...card, background: '#0D1A14', border: '1px solid #1D9E7544', marginBottom: '16px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div>
            <div style={{ fontSize: '10px', color: '#1D9E75', marginBottom: '4px' }}>{t('nextActionTitle')}</div>
            <div style={{ fontSize: '14px', fontWeight: '500', color: '#1D9E75' }}>
              {nextAction.key ? t(nextAction.key, { n: nextAction.count }) : nextAction.label}
            </div>
          </div>
          <span style={{ fontSize: '10px', padding: '3px 10px', borderRadius: '8px', background: wo.tracking_mode === 'simple' ? 'rgba(127,119,221,0.15)' : 'rgba(85,85,85,0.3)', color: wo.tracking_mode === 'simple' ? '#7F77DD' : '#888', border: `1px solid ${wo.tracking_mode === 'simple' ? '#7F77DD44' : '#3A3A3A'}`, whiteSpace: 'nowrap' }}>
            {wo.tracking_mode === 'simple' ? t('modeSimple') : t('modeDetailed')}
          </span>
        </div>
      )}

      {/* KPI Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, 1fr)', gap: '10px', marginBottom: '16px' }}>
        {[
          { label: t('kpiStatus'), value: status(wo.status), color: WO_STATUS_COLOR[wo.status] },
          { label: t('kpiLead'), value: wo.responsible?.name ?? '—', color: '#F0EEE9' },
          { label: t('kpiStart'), value: wo.started_at ? dateTime(wo.started_at) : '—', color: '#F0EEE9' },
          { label: t('kpiWorked'), value: formatWorkedTime(workedMin), color: wo.status === 'in_progress' ? '#FF6B00' : '#F0EEE9' },
          {
            label: t('kpiConference'),
            value: conferenceWaived ? t('confWaived')
              : conferenceStatus === 'approved' ? t('confApproved')
              : conferenceStatus === 'rejected' ? t('confRejected')
              : wo.status === 'waiting_qc' ? t('confInReview') : t('confPending'),
            color: conferenceWaived ? '#888'
              : conferenceStatus === 'approved' ? '#1D9E75'
              : conferenceStatus === 'rejected' ? '#E24B4A' : '#555',
          },
        ].map(k => (
          <div key={k.label} style={{ background: '#141414', border: '1px solid #2A2A2A', borderRadius: '10px', padding: '14px' }}>
            <div style={{ fontSize: '10px', color: '#555', marginBottom: '4px' }}>{k.label.toUpperCase()}</div>
            <div suppressHydrationWarning style={{ fontSize: '13px', fontWeight: '500', color: k.color }}>{k.value}</div>
          </div>
        ))}
      </div>

      {/* Botões de ação */}
      <div style={{ display: 'flex', gap: '8px', marginBottom: '16px', flexWrap: 'wrap' }}>
        {wo.status === 'waiting' && (
          <button onClick={handleStart} disabled={pending} style={btn('#1D9E75')}>{t('btnStart')}</button>
        )}
        {wo.status === 'in_progress' && (<>
          <button onClick={() => setPauseModal(true)} disabled={pending} style={btn('#2A2A2A', '#888')}>{t('btnPause')}</button>
          <button onClick={handleFinish} disabled={pending} style={btn('#FF6B00')}>{t('btnFinish')}</button>
        </>)}
        {wo.status === 'paused' && (
          <button onClick={handleResume} disabled={pending} style={btn('#FF6B00')}>{t('btnResume')}</button>
        )}
        {wo.status === 'waiting_qc' && wo.tracking_mode === 'simple' && canReview && (<>
          <button onClick={handleApproveSimpleQC} disabled={pending} style={btn('#1D9E75')}>{t('btnApprove')}</button>
          <button onClick={() => setSimpleQcRejectModal(true)} disabled={pending} style={btn('#E24B4A')}>{t('btnReturn')}</button>
        </>)}
        {wo.status === 'waiting_qc' && wo.tracking_mode !== 'simple' && !qcMode && wo.quality_check && (
          <button onClick={() => setQcMode(true)} style={btn('#7F77DD')}>{t('btnStartQc')}</button>
        )}
        {wo.status === 'qc_rejected' && (
          <button onClick={handleReturnToRepair} disabled={pending} style={btn('#FF6B00')}>{t('btnReturnRepair')}</button>
        )}
        {wo.status === 'completed' && (
          <button onClick={handleReadyToInvoice} disabled={pending} style={btn('#1D9E75')}>{t('btnReady')}</button>
        )}
        {wo.status === 'ready_to_invoice' && (
          <a href={`/pagamentos?wo=${wo.id}#fila-faturamento`} style={{ ...btn('#1D9E75'), display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }}>
            {t('btnCreateInvoice')}
          </a>
        )}
        <button onClick={() => setAddTechModal(true)} style={btn('#1A1A1A', '#888')}>{t('btnAddTech')}</button>
      </div>

      {/* Painéis */}
      <div style={card}>
        <div style={{ fontSize: '11px', color: '#555', marginBottom: '14px' }}>
          {t('panelsTitle', { done: wo.items.filter(i => i.status === 'completed').length, total: wo.items.length })}
        </div>
        {wo.items.length === 0 ? (
          <div style={{ fontSize: '13px', color: '#555', padding: '12px 0' }}>{t('panelsEmpty')}</div>
        ) : (
          wo.items.map(item => (
            <div key={item.id} style={{ display: 'grid', gridTemplateColumns: '1fr 80px 90px 140px', gap: '10px', alignItems: 'center', padding: '10px 0', borderBottom: '1px solid #1A1A1A' }}>
              <div>
                <div style={{ fontSize: '13px', fontWeight: '500' }}>{item.part_label}</div>
                <div style={{ fontSize: '11px', color: '#555' }}>{t('dents', { n: item.dent_count })} · {priceTbd(item.part_id) ? t('osPriceTbd') : `¥${Number(item.subtotal).toLocaleString('ja-JP')}`}</div>
              </div>
              <span style={{ fontSize: '10px', padding: '2px 8px', borderRadius: '6px', background: `${ITEM_STATUS_COLOR[item.status]}22`, color: ITEM_STATUS_COLOR[item.status], textAlign: 'center' }}>
                {itemStatus(item.status)}
              </span>
              <div suppressHydrationWarning style={{ fontSize: '10px', color: '#555' }}>
                {item.completed_at ? time(item.completed_at) : ''}
              </div>
              {['in_progress', 'waiting'].includes(wo.status) && (
                <div style={{ display: 'flex', gap: '4px' }}>
                  {item.status !== 'in_progress' && (
                    <button onClick={() => handleItemStatus(item.id, 'in_progress')} disabled={pending}
                      style={{ fontSize: '10px', padding: '3px 7px', background: '#FF6B0022', color: '#FF6B00', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
                      {t('itemStart')}
                    </button>
                  )}
                  {item.status !== 'completed' && (
                    <button onClick={() => handleItemStatus(item.id, 'completed')} disabled={pending}
                      style={{ fontSize: '10px', padding: '3px 7px', background: '#1D9E7522', color: '#1D9E75', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
                      ✓ OK
                    </button>
                  )}
                  {item.status !== 'issue' && (
                    <button onClick={() => handleItemStatus(item.id, 'issue')} disabled={pending}
                      style={{ fontSize: '10px', padding: '3px 7px', background: '#E24B4A22', color: '#E24B4A', border: 'none', borderRadius: '4px', cursor: 'pointer' }}>
                      ⚠
                    </button>
                  )}
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {/* Técnicos */}
      <div style={card}>
        <div style={{ fontSize: '11px', color: '#555', marginBottom: '12px' }}>{t('teamTitle')}</div>
        {wo.technicians.length === 0
          ? <div style={{ fontSize: '13px', color: '#555' }}>{t('teamEmpty')}</div>
          : wo.technicians.map(wt => (
            <div key={wt.id} style={{ display: 'flex', alignItems: 'center', gap: '10px', padding: '8px 0', borderBottom: '1px solid #1A1A1A' }}>
              <div style={{ width: '32px', height: '32px', borderRadius: '50%', background: wt.role === 'lead' ? 'rgba(255,107,0,0.15)' : 'rgba(29,158,117,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: '600', color: wt.role === 'lead' ? '#FF6B00' : '#1D9E75' }}>
                {wt.technicians?.name?.charAt(0)}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '13px' }}>{wt.technicians?.name}</div>
                <div style={{ fontSize: '11px', color: '#555' }}>{wt.role === 'lead' ? t('roleLead') : t('roleAssistant')}</div>
              </div>
            </div>
          ))
        }
      </div>

      {/* Timeline */}
      <div style={card}>
        <div style={{ fontSize: '11px', color: '#555', marginBottom: '14px' }}>{t('timelineTitle')}</div>
        {wo.events.length === 0
          ? <div style={{ fontSize: '13px', color: '#555' }}>{t('timelineEmpty')}</div>
          : [...wo.events].reverse().map(ev => (
            <div key={ev.id} style={{ display: 'flex', gap: '12px', padding: '8px 0', borderBottom: '1px solid #1A1A1A' }}>
              <div suppressHydrationWarning style={{ fontSize: '11px', color: '#555', minWidth: '90px' }}>
                {dateTime(ev.created_at)}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontSize: '12px', color: '#F0EEE9' }}>
                  {ev.event_type === 'ready_to_invoice' && ev.payload?.action === 'invoiced'
                    ? t('invoiceIssued')
                    : event(ev.event_type)}
                </div>
                {ev.payload?.reason_notes && <div style={{ fontSize: '11px', color: '#555', marginTop: '2px' }}>{ev.payload.reason_notes}</div>}
                {ev.payload?.rejection_reason && <div style={{ fontSize: '11px', color: '#E24B4A', marginTop: '2px' }}>{ev.payload.rejection_reason}</div>}
                {ev.payload?.part_label && <div style={{ fontSize: '11px', color: '#888', marginTop: '2px' }}>{ev.payload.part_label}</div>}
              </div>
            </div>
          ))
        }
      </div>

      {/* QC Checklist */}
      {qcMode && wo.quality_check && (
        <div style={card}>
          <div style={{ fontSize: '13px', fontWeight: '500', marginBottom: '16px' }}>{t('qcTitle')}</div>
          {QC_CHECKS.map(c => (
            <div key={c.key} style={{ display: 'grid', gridTemplateColumns: '1fr 180px', gap: '10px', alignItems: 'center', marginBottom: '10px' }}>
              <span style={{ fontSize: '13px' }}>{qcCheck(c.key)}</span>
              <div style={{ display: 'flex', gap: '4px' }}>
                {(['approved', 'rejected', 'na'] as const).map(r => (
                  <button key={r} onClick={() => setQcItems(p => ({ ...p, [c.key]: { ...p[c.key], result: r } }))}
                    style={{ flex: 1, height: '30px', border: 'none', borderRadius: '5px', fontSize: '10px', cursor: 'pointer', fontWeight: '500',
                      background: qcItems[c.key]?.result === r ? (r === 'approved' ? '#1D9E75' : r === 'rejected' ? '#E24B4A' : '#555') : '#2A2A2A',
                      color: qcItems[c.key]?.result === r ? '#fff' : '#555',
                    }}>
                    {r === 'approved' ? '✓' : r === 'rejected' ? '✗' : 'N/A'}
                  </button>
                ))}
              </div>
            </div>
          ))}
          <div style={{ marginTop: '12px', marginBottom: '10px' }}>
            <label style={{ fontSize: '11px', color: '#555', display: 'block', marginBottom: '4px' }}>{t('qcNotes')}</label>
            <input value={qcNotes} onChange={e => setQcNotes(e.target.value)} style={input} />
          </div>
          <div style={{ marginBottom: '14px' }}>
            <label style={{ fontSize: '11px', color: '#555', display: 'block', marginBottom: '4px' }}>{t('qcRejReason')}</label>
            <input value={qcRejReason} onChange={e => setQcRejReason(e.target.value)} style={input} placeholder={t('qcRejPlaceholder')} />
          </div>
          <div style={{ display: 'flex', gap: '8px' }}>
            <button onClick={() => setQcMode(false)} style={btn('#2A2A2A', '#888')}>{t('cancel')}</button>
            <button onClick={() => handleSubmitQC(false)} disabled={pending || !qcRejReason} style={btn('#E24B4A')}>{t('qcReject')}</button>
            <button onClick={() => handleSubmitQC(true)} disabled={pending} style={btn('#1D9E75')}>{t('qcApprove')}</button>
          </div>
        </div>
      )}

      {/* Modal devolução QC simples */}
      {simpleQcRejectModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div role="dialog" aria-modal="true" aria-labelledby="return-qc-title" style={{ background: '#141414', border: '1px solid #2A2A2A', borderRadius: '12px', padding: '20px', width: 'min(420px, calc(100vw - 32px))', maxHeight: 'calc(100dvh - 32px)', overflowY: 'auto', boxSizing: 'border-box' }}>
            <h3 id="return-qc-title" style={{ fontSize: '14px', fontWeight: '500', marginBottom: '6px' }}>{t('returnTitle')}</h3>
            <p style={{ fontSize: '12px', color: '#888', marginBottom: '16px' }}>{t('returnHelp')}</p>
            <fieldset disabled={pending} style={{ border: 0, padding: 0, margin: '0 0 12px' }}>
              <legend style={{ fontSize: '12px', marginBottom: '4px' }}>{t('returnParts')}</legend>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 34, fontSize: 13 }}>
                <input type="checkbox" checked={returnItems.length === 0} onChange={() => setReturnItems([])} disabled={returnItems.length === 0} />
                {t('returnWholeVehicle')}
              </label>
              <div style={{ maxHeight: '160px', overflowY: 'auto' }}>
                {wo.items.map(item => (
                  <label key={item.id} style={{ display: 'flex', alignItems: 'center', gap: 8, minHeight: 34, fontSize: 13 }}>
                    <input type="checkbox" checked={returnItems.includes(item.id)} onChange={event => {
                      const checked = event.target.checked
                      setReturnItems(current => checked ? [...current, item.id] : current.filter(id => id !== item.id))
                    }} />
                    {item.part_label}
                  </label>
                ))}
              </div>
            </fieldset>
            <label htmlFor="simple-qc-reason" style={{ fontSize: '12px', display: 'block', marginBottom: '4px' }}>{t('returnReason')}</label>
            <select id="simple-qc-reason" value={returnReason} disabled={pending} onChange={event => {
              const value = event.target.value
              setReturnReason(isSimpleQCReturnReason(value) ? value : '')
            }} style={{ ...input, boxSizing: 'border-box', marginBottom: '12px' }}>
              <option value="">{t('returnChooseReason')}</option>
              {simpleQCReturnReasons.map(reason => (
                <option key={reason} value={reason}>{simpleQCReturnReasonLabel(reason, language)}</option>
              ))}
            </select>
            <label htmlFor="simple-qc-note" style={{ fontSize: '12px', display: 'block', marginBottom: '4px' }}>
              {t(returnReason === 'other' ? 'returnNoteRequired' : 'returnNoteOptional')}
            </label>
            <textarea
              id="simple-qc-note"
              value={returnNote}
              disabled={pending}
              onChange={event => setReturnNote(event.target.value)}
              placeholder={t('returnPlaceholder')}
              maxLength={simpleQCReturnNoteLimit}
              rows={3}
              style={{ ...input, height: 'auto', padding: '8px 10px', resize: 'vertical', marginBottom: '16px', boxSizing: 'border-box' }}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              <button onClick={closeReturn} disabled={pending} style={btn('#2A2A2A', '#888')}>{t('cancel')}</button>
              <button onClick={handleRejectSimpleQC} disabled={pending || !returnReason || (returnReason === 'other' && !returnNote.trim())} style={{ ...btn('#E24B4A'), flex: 1 }}>{t('returnConfirm')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de pausa */}
      {pauseModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div style={{ background: '#141414', border: '1px solid #2A2A2A', borderRadius: '12px', padding: '24px', width: '360px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: '500', marginBottom: '16px' }}>{t('pauseTitle')}</h3>
            <label style={{ fontSize: '11px', color: '#555', display: 'block', marginBottom: '4px' }}>{t('pauseReasonLabel')}</label>
            <select value={pauseReason} onChange={e => setPauseReason(e.target.value)} style={{ ...input, marginBottom: '10px' }}>
              {Object.keys(PAUSE_REASON_LABEL).map(k => <option key={k} value={k}>{pauseReasonLabel(k)}</option>)}
            </select>
            <label style={{ fontSize: '11px', color: '#555', display: 'block', marginBottom: '4px' }}>{t('notesOptional')}</label>
            <input value={pauseNotes} onChange={e => setPauseNotes(e.target.value)} style={{ ...input, marginBottom: '16px' }} />
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => setPauseModal(false)} style={btn('#2A2A2A', '#888')}>{t('cancel')}</button>
              <button onClick={handlePause} disabled={pending} style={{ ...btn('#FF6B00'), flex: 1 }}>{t('pauseConfirm')}</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal adicionar técnico */}
      {addTechModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div style={{ background: '#141414', border: '1px solid #2A2A2A', borderRadius: '12px', padding: '24px', width: '320px' }}>
            <h3 style={{ fontSize: '14px', fontWeight: '500', marginBottom: '16px' }}>{t('addTechTitle')}</h3>
            <select value={selectedTech} onChange={e => setSelectedTech(e.target.value)} style={{ ...input, marginBottom: '16px' }}>
              <option value="">{t('selectPlaceholder')}</option>
              {technicians
                .filter(tc => !wo.technicians.some(wt => wt.technician_id === tc.id))
                .map(tc => <option key={tc.id} value={tc.id}>{tc.name}</option>)}
            </select>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => setAddTechModal(false)} style={btn('#2A2A2A', '#888')}>{t('cancel')}</button>
              <button onClick={handleAddTech} disabled={!selectedTech || pending} style={{ ...btn('#1D9E75'), flex: 1 }}>{t('add')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
