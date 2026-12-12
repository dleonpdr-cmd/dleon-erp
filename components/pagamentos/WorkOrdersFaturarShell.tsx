'use client'

import { useState, useTransition } from 'react'
import type { WorkOrderParaFaturar } from '@/app/api/payments/actions'
import { criarFaturaWorkOrders } from '@/app/api/payments/actions'

const card: React.CSSProperties = {
  background: '#141414', border: '1px solid #2A2A2A',
  borderRadius: '10px', padding: '16px',
}
const btn = (bg: string, color = '#fff'): React.CSSProperties => ({
  height: '36px', padding: '0 16px', background: bg, border: 'none',
  borderRadius: '6px', color, cursor: 'pointer', fontSize: '12px',
  fontWeight: '500', whiteSpace: 'nowrap' as const,
})
const input: React.CSSProperties = {
  height: '36px', background: '#1A1A1A', border: '1px solid #2A2A2A',
  borderRadius: '6px', color: '#F0EEE9', fontSize: '12px',
  padding: '0 10px', outline: 'none', width: '100%', boxSizing: 'border-box',
}

type Props = {
  workOrders: WorkOrderParaFaturar[]
}

export default function WorkOrdersFaturarShell({ workOrders }: Props) {
  const [selected, setSelected]           = useState<Set<string>>(new Set())
  const [faturaModal, setFaturaModal]     = useState(false)
  const [valorTotal, setValorTotal]       = useState('')
  const [dataVencimento, setDataVencimento] = useState('')
  const [observacoes, setObservacoes]     = useState('')
  const [msg, setMsg]                     = useState('')
  const [faturaId, setFaturaId]           = useState<string | null>(null)
  const [pending, startT]                 = useTransition()

  const fmt = (n: number) => '¥' + n.toLocaleString('ja-JP')

  function flash(m: string, error = false) {
    setMsg((error ? '❌ ' : '✅ ') + m)
    setTimeout(() => setMsg(''), 6000)
  }

  function toggleSelect(id: string) {
    setSelected(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  function openFaturaModal() {
    if (selected.size === 0) { flash('Selecione ao menos uma OS.', true); return }
    const selectedWOs = workOrders.filter(wo => selected.has(wo.id))
    const hasMissingAmount = selectedWOs.some(wo => wo.invoice_amount === null)
    const total = selectedWOs.reduce((sum, wo) => sum + (wo.invoice_amount ?? 0), 0)
    setValorTotal(!hasMissingAmount && total > 0 ? String(total) : '')
    setDataVencimento(new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10))
    setObservacoes('')
    setFaturaModal(true)
  }

  function handleFaturar() {
    const selectedWOs = workOrders.filter(wo => selected.has(wo.id))
    if (selectedWOs.length === 0) return

    // All selected WOs must belong to same customer
    const customerIds = new Set(selectedWOs.map(wo => wo.case.customer_id))
    if (customerIds.size > 1) {
      flash('OS selecionadas pertencem a clientes diferentes. Fature separadamente.', true)
      return
    }

    const customerId = selectedWOs[0].case.customer_id
    const valor = Number(valorTotal)
    if (!valor || valor <= 0) { flash('Informe um valor válido.', true); return }
    if (!dataVencimento) { flash('Informe a data de vencimento.', true); return }

    startT(async () => {
      const r = await criarFaturaWorkOrders({
        workOrderIds: Array.from(selected),
        customerId,
        valorTotal: valor,
        dataVencimento,
        observacoes: observacoes || undefined,
      })
      if (r.error) {
        flash(r.error, true)
      } else {
        setFaturaId(r.faturaId)
        setFaturaModal(false)
        setSelected(new Set())
        flash(`Fatura criada com sucesso!`)
      }
    })
  }

  // Filter out WOs that were just invoiced in this session
  const visible = workOrders.filter(wo => !faturaId || !selected.has(wo.id))

  return (
    <div style={{ marginTop: '32px' }}>
      {/* Header */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px' }}>
        <div>
          <h2 style={{ fontSize: '15px', fontWeight: '500' }}>Fila de Faturamento — OS</h2>
          <p style={{ fontSize: '12px', color: '#555', marginTop: '2px' }}>Ordens de serviço prontas para faturar</p>
        </div>
        {selected.size > 0 && (
          <button onClick={openFaturaModal} style={btn('#1D9E75')}>
            $ Faturar {selected.size} OS{selected.size > 1 ? 's' : ''}
          </button>
        )}
      </div>

      {/* Flash */}
      {msg && (
        <div style={{ padding: '8px 14px', marginBottom: '12px', borderRadius: '6px', fontSize: '12px',
          background: msg.startsWith('✅') ? 'rgba(29,158,117,0.1)' : 'rgba(226,75,74,0.1)',
          border: `1px solid ${msg.startsWith('✅') ? '#1D9E75' : '#E24B4A'}`,
          color: msg.startsWith('✅') ? '#1D9E75' : '#F09595',
        }}>
          {msg}
        </div>
      )}

      <div style={card}>
        {/* Header row */}
        <div style={{ display: 'grid', gridTemplateColumns: '32px 120px 1fr 110px 100px 90px', gap: '0', fontSize: '10px', color: '#555', borderBottom: '1px solid #1E1E1E', paddingBottom: '8px', marginBottom: '4px' }}>
          <span />
          <span>OS</span>
          <span>CLIENTE / VEÍCULO</span>
          <span style={{ textAlign: 'right' }}>VALOR</span>
          <span style={{ textAlign: 'center' }}>CONFERÊNCIA</span>
          <span style={{ textAlign: 'right' }}>LIBERADO</span>
        </div>

        {visible.length === 0 && (
          <div style={{ fontSize: '13px', color: '#555', padding: '20px 0', textAlign: 'center' }}>
            Nenhuma OS aguardando faturamento.
          </div>
        )}

        {visible.map(wo => {
          const sel = selected.has(wo.id)
          return (
            <div
              key={wo.id}
              onClick={() => toggleSelect(wo.id)}
              style={{
                display: 'grid', gridTemplateColumns: '32px 120px 1fr 110px 100px 90px',
                gap: '0', padding: '10px 0', borderBottom: '1px solid #1A1A1A',
                alignItems: 'center', cursor: 'pointer',
                background: sel ? 'rgba(29,158,117,0.05)' : 'transparent',
              }}
            >
              {/* Checkbox */}
              <span style={{
                width: '16px', height: '16px', borderRadius: '4px', display: 'inline-block',
                background: sel ? '#1D9E75' : 'transparent',
                border: `1px solid ${sel ? '#1D9E75' : '#3A3A3A'}`,
                flexShrink: 0,
              }} />
              {/* OS number */}
              <span style={{ fontFamily: 'monospace', fontSize: '12px', color: '#FF6B00' }}>{wo.wo_number}</span>
              {/* Cliente / veículo */}
              <div>
                <div style={{ fontSize: '13px', color: '#F0EEE9' }}>{wo.case.customer_name}</div>
                <div style={{ fontSize: '11px', color: '#555' }}>
                  {wo.case.vehicle_make} {wo.case.vehicle_model} · {wo.case.vehicle_plate}
                </div>
              </div>
              {/* Valor */}
              <span style={{ fontSize: '13px', textAlign: 'right', color: '#F0EEE9' }}>
                {wo.invoice_amount !== null ? fmt(wo.invoice_amount) : '—'}
              </span>
              {/* QC */}
              <span style={{ textAlign: 'center', fontSize: '11px' }}>
                {wo.qc_required
                  ? <span style={{ color: '#1D9E75' }}>✓ Conferido</span>
                  : <span style={{ color: '#888' }}>Dispensado</span>}
              </span>
              {/* Data */}
              <span suppressHydrationWarning style={{ fontSize: '11px', textAlign: 'right', color: '#555' }}>
                {wo.ready_to_invoice_at
                  ? new Date(wo.ready_to_invoice_at).toLocaleDateString('pt-BR')
                  : '—'}
              </span>
            </div>
          )
        })}
      </div>

      {/* Fatura modal */}
      {faturaModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div style={{ background: '#141414', border: '1px solid #2A2A2A', borderRadius: '12px', padding: '24px', width: '420px' }}>
            <h3 style={{ fontSize: '15px', fontWeight: '500', marginBottom: '6px' }}>Criar fatura</h3>
            <p style={{ fontSize: '12px', color: '#888', marginBottom: '20px' }}>
              {selected.size} OS selecionada{selected.size > 1 ? 's' : ''} ·{' '}
              {workOrders.find(w => selected.has(w.id))?.case.customer_name}
            </p>

            <div style={{ marginBottom: '12px' }}>
              <label style={{ fontSize: '11px', color: '#555', display: 'block', marginBottom: '4px' }}>Valor total (¥) *</label>
              <input
                type="number" min="1" step="1"
                value={valorTotal}
                onChange={e => setValorTotal(e.target.value)}
                placeholder="Ex: 150000"
                style={input}
              />
            </div>
            <div style={{ marginBottom: '12px' }}>
              <label style={{ fontSize: '11px', color: '#555', display: 'block', marginBottom: '4px' }}>Data de vencimento *</label>
              <input
                type="date"
                value={dataVencimento}
                onChange={e => setDataVencimento(e.target.value)}
                style={input}
              />
            </div>
            <div style={{ marginBottom: '20px' }}>
              <label style={{ fontSize: '11px', color: '#555', display: 'block', marginBottom: '4px' }}>Observações (opcional)</label>
              <textarea
                value={observacoes}
                onChange={e => setObservacoes(e.target.value)}
                rows={2}
                style={{ ...input, height: 'auto', padding: '8px 10px', resize: 'vertical' }}
              />
            </div>

            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => setFaturaModal(false)} style={btn('#2A2A2A', '#888')}>Cancelar</button>
              <button
                onClick={handleFaturar}
                disabled={pending || !valorTotal || !dataVencimento}
                style={{ ...btn('#1D9E75'), flex: 1, opacity: pending ? 0.7 : 1 }}
              >
                {pending ? 'Processando...' : '$ Emitir fatura'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
