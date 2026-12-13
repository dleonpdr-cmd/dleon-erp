'use client'

import { useMemo, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createWorkOrder } from '@/app/api/work-orders/actions'
import { useAppLanguage } from '@/components/AppLanguage'
import { catalogIdFromPartName, catalogPartIds, catalogPartName, estimateCopy } from '@/lib/estimate-language'

export type OSDocItem = {
  id: string
  part_id: string | null
  part_label: string | null
  dent_count: number | null
  subtotal: number | null
}
export type OSDocument = {
  id: string
  doc_number: string
  total_amount: number
  doc_status: string
  items: OSDocItem[]
}
export type OSCasePart = { part_name: string; dent_count: number | null; subtotal: number | null }

type Props = {
  caseId: string
  vehicleLabel: string
  documents: OSDocument[]
  caseParts: OSCasePart[]
  technicians: { id: string; name: string }[]
  /** Técnico já vinculado ao caso (vem pré-selecionado). */
  defaultTechnicianId?: string
}

type CustomRow = { partId: string; dents: string; price: string }

const input: React.CSSProperties = {
  height: '36px', background: '#1A1A1A', border: '1px solid #2A2A2A',
  borderRadius: '6px', color: '#F0EEE9', fontSize: '12px',
  padding: '0 10px', outline: 'none', width: '100%', boxSizing: 'border-box',
}
const label: React.CSSProperties = { fontSize: '11px', color: '#555', display: 'block', marginBottom: '4px' }

function initialDocId(documents: OSDocument[]) {
  // documentos chegam do mais novo para o mais antigo: emitido mais recente, senão rascunho mais recente
  return documents.find(d => d.doc_status === 'issued')?.id ?? documents[0]?.id ?? ''
}

export default function CreateOSBtn({ caseId, vehicleLabel, documents, caseParts, technicians, defaultTechnicianId }: Props) {
  const router = useRouter()
  const { t, language, yen, error: translateError } = useAppLanguage()
  const copy = estimateCopy(language)
  const [open, setOpen] = useState(false)
  const [pending, startT] = useTransition()
  const [docId, setDocId] = useState(() => initialDocId(documents))
  const [techId, setTechId] = useState(defaultTechnicianId ?? '')
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')

  const doc = documents.find(d => d.id === docId) ?? null
  const docItems = useMemo(() => doc?.items ?? [], [doc])
  const [unchecked, setUnchecked] = useState<Set<string>>(new Set())

  // Sem orçamento: começa com as peças já marcadas no caso
  const [rows, setRows] = useState<CustomRow[]>(() => {
    const seen = new Set<string>()
    const out: CustomRow[] = []
    for (const p of caseParts) {
      const partId = catalogIdFromPartName(p.part_name)
      if (!partId || seen.has(partId)) continue
      seen.add(partId)
      out.push({
        partId,
        dents: p.dent_count && p.dent_count > 0 ? String(p.dent_count) : '',
        price: p.subtotal && p.subtotal > 0 ? String(Math.round(Number(p.subtotal))) : '',
      })
    }
    return out
  })
  const [toAdd, setToAdd] = useState('')

  function changeDoc(id: string) {
    setDocId(id)
    setUnchecked(new Set())
    setError('')
  }
  function toggleItem(id: string) {
    setUnchecked(prev => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }
  function updateRow(partId: string, patch: Partial<CustomRow>) {
    setRows(prev => prev.map(r => r.partId === partId ? { ...r, ...patch } : r))
  }

  function handleCreate() {
    setError('')
    let itemIds: string[] | undefined
    let customItems: { partId: string; dentCount: number; unitPrice: number | null }[] | undefined

    if (doc) {
      const pdr = docItems
      itemIds = pdr.filter(i => !unchecked.has(i.id)).map(i => i.id)
      if (pdr.length > 0 && itemIds.length === 0) { setError(t('osNeedPart')); return }
    } else {
      if (rows.length === 0) { setError(t('osNeedPart')); return }
      customItems = []
      for (const r of rows) {
        const dents = Number(r.dents)
        if (!Number.isInteger(dents) || dents < 1 || dents > 999) {
          setError(translateError('Informe a quantidade de amassados (1 a 999)'))
          return
        }
        const price = r.price.trim() === '' ? null : Number(r.price)
        if (price !== null && (!Number.isFinite(price) || price < 0)) { setError(translateError('Preço inválido')); return }
        customItems.push({ partId: r.partId, dentCount: dents, unitPrice: price })
      }
    }

    startT(async () => {
      const r = await createWorkOrder(caseId, {
        documentId: doc?.id,
        itemIds,
        customItems,
        responsibleTechnicianId: techId || undefined,
        notes: notes || undefined,
      })
      if (r.error) { setError(translateError(r.error)); return }
      setOpen(false)
      router.push(`/work-orders/${r.id}`)
    })
  }

  const availableToAdd = catalogPartIds.filter(id => !rows.some(r => r.partId === id))

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        style={{ fontSize: '12px', color: '#FF6B00', background: 'none', border: 'none', cursor: 'pointer', padding: 0 }}
      >
        {t('osCreateBtn')}
      </button>

      {open && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
          <div style={{ background: '#141414', border: '1px solid #2A2A2A', borderRadius: '12px', padding: '24px', width: 'min(480px, calc(100vw - 32px))', maxHeight: '90vh', overflowY: 'auto' }}>
            <h3 style={{ fontSize: '14px', fontWeight: '500', marginBottom: '16px' }}>{t('osCreateTitle')}</h3>

            {error && (
              <div role="alert" style={{ padding: '8px 12px', marginBottom: '14px', borderRadius: '6px', fontSize: '12px', background: 'rgba(226,75,74,0.1)', border: '1px solid #E24B4A', color: '#F09595' }}>
                {error}
              </div>
            )}

            <div style={{ marginBottom: '12px' }}>
              <span style={label}>{t('osVehicle')}</span>
              <div data-testid="os-vehicle" style={{ fontSize: '13px', color: '#F0EEE9' }}>{vehicleLabel}</div>
            </div>

            <label htmlFor="os-tech" style={label}>
              {t('osTechnician')}{defaultTechnicianId && techId === defaultTechnicianId ? ` · ${t('osTechFromCase')}` : ''}
            </label>
            <select id="os-tech" value={techId} onChange={e => setTechId(e.target.value)} style={{ ...input, marginBottom: '12px' }}>
              <option value="">{t('osNoTechnician')}</option>
              {technicians.map(tc => (
                <option key={tc.id} value={tc.id}>{tc.name}</option>
              ))}
            </select>

            <label htmlFor="os-doc" style={label}>{t('osEstimate')}</label>
            <select id="os-doc" value={docId} onChange={e => changeDoc(e.target.value)} style={{ ...input, marginBottom: '14px' }}>
              <option value="">{t('osNoEstimate')}</option>
              {documents.map(d => (
                <option key={d.id} value={d.id}>
                  {d.doc_number} · {yen(Number(d.total_amount))} ({d.doc_status === 'issued' ? t('osEstIssued') : t('osEstDraft')})
                </option>
              ))}
            </select>

            <div style={{ borderTop: '1px solid #222', paddingTop: '12px', marginBottom: '14px' }}>
              <div style={{ fontSize: '12px', fontWeight: '500', marginBottom: '4px' }}>{t('osPartsTitle')}</div>
              <p style={{ fontSize: '11px', color: '#666', margin: '0 0 10px' }}>
                {t(doc ? 'osPartsFromEst' : 'osPartsFromCase')}
              </p>

              {doc ? (
                docItems.length === 0 ? (
                  <div style={{ fontSize: '12px', color: '#666' }}>{t('osNoParts')}</div>
                ) : docItems.map(it => {
                  const checked = !unchecked.has(it.id)
                  return (
                    <label key={it.id} data-testid="os-doc-part" style={{ display: 'grid', gridTemplateColumns: '20px 1fr auto auto', gap: '8px', alignItems: 'center', padding: '6px 0', borderBottom: '1px solid #1A1A1A', fontSize: '12px', cursor: 'pointer', opacity: checked ? 1 : 0.5 }}>
                      <input type="checkbox" checked={checked} onChange={() => toggleItem(it.id)} />
                      <span>{copy.part({ part_id: it.part_id ?? undefined, part_label: it.part_label ?? undefined })}</span>
                      <span style={{ color: '#888' }}>{it.dent_count ?? 0} {t('osDents')}</span>
                      <span style={{ color: it.subtotal == null ? '#a259ff' : '#F0EEE9', minWidth: '70px', textAlign: 'right' }}>
                        {it.subtotal == null ? t('osPriceTbd') : yen(Number(it.subtotal))}
                      </span>
                    </label>
                  )
                })
              ) : (
                <>
                  {rows.length === 0 && <div style={{ fontSize: '12px', color: '#666', marginBottom: '8px' }}>{t('osNoParts')}</div>}
                  {rows.map(r => (
                    <div key={r.partId} data-testid="os-custom-part" style={{ display: 'grid', gridTemplateColumns: '1fr 64px 96px 24px', gap: '6px', alignItems: 'center', marginBottom: '6px' }}>
                      <span style={{ fontSize: '12px' }}>{catalogPartName(r.partId, language)}</span>
                      <input
                        aria-label={`${catalogPartName(r.partId, language)} · ${t('osDents')}`}
                        type="number" min="1" max="999" inputMode="numeric"
                        placeholder={t('osDents')}
                        value={r.dents}
                        onChange={e => updateRow(r.partId, { dents: e.target.value })}
                        style={{ ...input, padding: '0 6px', textAlign: 'center' }}
                      />
                      <input
                        aria-label={`${catalogPartName(r.partId, language)} · ${t('osPricePh')}`}
                        type="number" min="0" inputMode="numeric"
                        placeholder={t('osPriceTbd')}
                        title={t('osPricePh')}
                        value={r.price}
                        onChange={e => updateRow(r.partId, { price: e.target.value })}
                        style={{ ...input, padding: '0 6px', textAlign: 'right' }}
                      />
                      <button
                        type="button" aria-label={t('osRemovePart')} title={t('osRemovePart')}
                        onClick={() => setRows(prev => prev.filter(x => x.partId !== r.partId))}
                        style={{ background: 'none', border: 'none', color: '#777', cursor: 'pointer', fontSize: '15px' }}
                      >×</button>
                    </div>
                  ))}
                  <select
                    aria-label={t('osAddPart')}
                    value={toAdd}
                    onChange={e => {
                      const id = e.target.value
                      if (id) setRows(prev => [...prev, { partId: id, dents: '', price: '' }])
                      setToAdd('')
                    }}
                    style={{ ...input, marginTop: '4px', color: '#FF6B00' }}
                  >
                    <option value="">{t('osAddPart')}</option>
                    {availableToAdd.map(id => (
                      <option key={id} value={id}>{catalogPartName(id, language)}</option>
                    ))}
                  </select>
                </>
              )}
            </div>

            <label htmlFor="os-notes" style={label}>{t('osNotes')}</label>
            <input id="os-notes" value={notes} onChange={e => setNotes(e.target.value)} style={{ ...input, marginBottom: '20px' }} placeholder={t('osNotesPh')} />

            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => { setOpen(false); setError('') }} style={{ height: '36px', padding: '0 16px', background: '#1A1A1A', border: '1px solid #2A2A2A', borderRadius: '6px', color: '#888', cursor: 'pointer', fontSize: '12px' }}>
                {t('cancel')}
              </button>
              <button onClick={handleCreate} disabled={pending} style={{ flex: 1, height: '36px', background: '#FF6B00', border: 'none', borderRadius: '6px', color: '#fff', cursor: 'pointer', fontSize: '12px', fontWeight: '500' }}>
                {pending ? t('osCreating') : t('osCreate')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
