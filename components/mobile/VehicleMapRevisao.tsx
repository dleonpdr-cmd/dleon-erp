'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { finalizarEstimativaMobile } from '@/app/api/estimativas/actions'

// ─── Constantes ────────────────────────────────────────────────────────────────

const PANEL_NAMES: Record<string, string> = {
  hood:  'Capô',
  lf:    'Para-lama dianteiro esq.',
  rf:    'Para-lama dianteiro dir.',
  ld:    'Porta dianteira esq.',
  lrd:   'Porta traseira esq.',
  rd:    'Porta dianteira dir.',
  rrd:   'Porta traseira dir.',
  roof:  'Teto',
  lq:    'Lateral traseira esq.',
  rq:    'Lateral traseira dir.',
  trunk: 'Porta-malas',
  rear:  'Para-choque traseiro',
}

const ALL_PANELS = [
  'hood', 'lf', 'rf', 'ld', 'lrd', 'rd', 'rrd',
  'roof', 'lq', 'rq', 'trunk', 'rear',
]

const STEP_MAP: Record<string, number> = {
  pending: 0, draft: 0, revision_requested: 0, returned: 0,
  submitted: 1, pricing_pending: 1, approved: 2, issued: 3, sent: 4,
}

const STEPS = ['Rascunho', 'Revisão', 'Aprovado', 'Emitido', 'Enviado']

type VehicleCondition = 'bom' | 'regular' | 'ruim' | 'nao_avaliado' | ''

const CONDITION_OPTIONS: { value: VehicleCondition; label: string }[] = [
  { value: 'bom',         label: 'Bom' },
  { value: 'regular',     label: 'Regular' },
  { value: 'ruim',        label: 'Ruim' },
  { value: 'nao_avaliado', label: 'Não foi possível avaliar' },
]

// ─── Tipos ─────────────────────────────────────────────────────────────────────

type PanelState = 'ok' | 'light' | 'severe'

interface Item {
  part_id: string
  part_label: string | null
  damage_level: string | null
  unit_price: number
  dent_count?: number | null
  press_line?: boolean | null
}

interface EvaluatedPanel {
  id: string
  name: string
  state: PanelState
  price: number
  dentCount: number
  pressLine: boolean
}

interface Props {
  documentId: string
  vehicleLabel: string
  approvalStatus: string
  submissionVersion: number
  revisionNote: string | null
  items: Item[]
  pricingDelegated?: boolean
  initialVehicleCondition?: string | null
  initialVehicleNotes?: string | null
}

// ─── Helpers ───────────────────────────────────────────────────────────────────

function stateFromItem(item: Item): PanelState {
  if (!item.damage_level && item.unit_price === 0) return 'ok'
  if (item.damage_level === 'Leve') return 'light'
  return 'severe'
}

function fmtPrice(yen: number) {
  if (yen === 0) return '—'
  return `¥${yen.toLocaleString('ja-JP')}`
}

// ─── Componente ────────────────────────────────────────────────────────────────

export default function VehicleMapRevisao({
  documentId,
  vehicleLabel,
  approvalStatus,
  submissionVersion,
  revisionNote,
  items,
  pricingDelegated = false,
  initialVehicleCondition,
  initialVehicleNotes,
}: Props) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [flash, setFlash] = useState('')
  const [done, setDone] = useState(false)

  // Estado geral do veículo (novo fluxo)
  const [vehicleCondition, setVehicleCondition] = useState<VehicleCondition>(
    (initialVehicleCondition as VehicleCondition) ?? ''
  )
  const [vehicleNotes, setVehicleNotes] = useState(initialVehicleNotes ?? '')

  // Monta map de itens por part_id
  const itemMap = Object.fromEntries(items.map(it => [it.part_id, it]))

  // Painéis avaliados (tem registro no banco)
  const evaluated: EvaluatedPanel[] = items.map(it => ({
    id: it.part_id,
    name: PANEL_NAMES[it.part_id] ?? it.part_label ?? it.part_id,
    state: stateFromItem(it),
    price: it.unit_price,
    dentCount: it.dent_count ?? 0,
    pressLine: it.press_line ?? false,
  }))

  // Painéis não avaliados
  const unevaluated = ALL_PANELS.filter(id => !itemMap[id])

  // Contagens por estado
  const okCount     = evaluated.filter(p => p.state === 'ok').length
  const lightCount  = evaluated.filter(p => p.state === 'light').length
  const severeCount = evaluated.filter(p => p.state === 'severe').length
  const total       = items.reduce((s, it) => s + it.unit_price, 0)

  const stepIdx = STEP_MAP[approvalStatus] ?? 0
  const isAlreadyReviewed = stepIdx >= 1 && !['submitted', 'pricing_pending'].includes(approvalStatus)

  const isRevisionRequested = approvalStatus === 'revision_requested' || approvalStatus === 'returned'

  // Validação do novo fluxo
  const conditionMissing = pricingDelegated && vehicleCondition === ''
  const notesMissing = pricingDelegated && vehicleCondition === 'nao_avaliado' && vehicleNotes.trim() === ''
  const canSubmit = !conditionMissing && !notesMissing

  const handleFinalizar = () => {
    if (pricingDelegated && !canSubmit) {
      if (conditionMissing) setFlash('Selecione o estado geral do veículo')
      else if (notesMissing) setFlash('Informe o motivo ao selecionar "Não foi possível avaliar"')
      return
    }

    startTransition(async () => {
      const { error } = await finalizarEstimativaMobile(
        documentId,
        submissionVersion,
        pricingDelegated ? vehicleCondition || undefined : undefined,
        pricingDelegated ? (vehicleNotes.trim() || undefined) : undefined,
      )
      if (error) {
        setFlash('Erro: ' + error)
        setTimeout(() => setFlash(''), 4000)
        return
      }
      setDone(true)
      setTimeout(() => router.push('/mobile'), 2200)
    })
  }

  // ── Tela de sucesso ──────────────────────────────────────────────────────────
  if (done) {
    return (
      <>
        <style>{`
          .vr-success {
            min-height: 100dvh; display: flex; flex-direction: column;
            align-items: center; justify-content: center;
            background: #0D0D0D; color: #F0EEE9; gap: 16px; padding: 32px;
            text-align: center;
          }
          .vr-success-icon {
            width: 72px; height: 72px; border-radius: 50%;
            background: #1D9E7520; border: 2px solid #1D9E75;
            display: flex; align-items: center; justify-content: center;
            font-size: 32px;
          }
          .vr-success h2 { font-size: 20px; font-weight: 700; margin: 0; }
          .vr-success p  { font-size: 14px; color: #888; margin: 0; }
        `}</style>
        <div className="vr-success">
          <div className="vr-success-icon">✓</div>
          <h2>{pricingDelegated ? 'Avaliação enviada!' : 'Orçamento enviado!'}</h2>
          <p>Redirecionando para o início…</p>
        </div>
      </>
    )
  }

  // ── Tela principal ───────────────────────────────────────────────────────────
  return (
    <>
      <style>{`
        :root {
          --vr-bg:      #0D0D0D;
          --vr-card:    #141414;
          --vr-border:  #1E1E1E;
          --vr-text:    #F0EEE9;
          --vr-muted:   #888;
          --vr-orange:  #FF6B00;
          --vr-green:   #1D9E75;
          --vr-red:     #E24B4A;
          --vr-gray:    #3A3A3A;
        }

        .vr-wrap {
          min-height: 100dvh;
          background: var(--vr-bg);
          color: var(--vr-text);
          font-family: system-ui, -apple-system, sans-serif;
          padding-bottom: 130px;
        }

        /* Header */
        .vr-header {
          display: flex; align-items: center; gap: 12px;
          padding: 16px 20px 10px;
          border-bottom: 1px solid var(--vr-border);
        }
        .vr-back {
          background: none; border: none; color: var(--vr-text);
          font-size: 20px; cursor: pointer; padding: 4px 6px;
          border-radius: 8px; line-height: 1;
        }
        .vr-back:hover { background: var(--vr-card); }
        .vr-headinfo { flex: 1; min-width: 0; }
        .vr-headinfo h1 {
          font-size: 15px; font-weight: 700; margin: 0; line-height: 1.3;
          white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
        }
        .vr-headinfo small { font-size: 11px; color: var(--vr-muted); }

        /* Stepper */
        .vr-flow {
          display: flex; padding: 16px 20px 10px;
          border-bottom: 1px solid var(--vr-border);
        }
        .vr-step {
          flex: 1; position: relative; text-align: center;
          color: var(--vr-muted); font-size: 10px;
        }
        .vr-step:before {
          content: ""; display: block; width: 14px; height: 14px;
          border-radius: 50%; margin: 0 auto 6px;
          background: #26313a; box-shadow: 0 0 0 3px var(--vr-bg);
        }
        .vr-step:not(:last-child):after {
          content: ""; height: 2px; position: absolute;
          left: calc(50% + 10px); right: calc(-50% + 10px);
          top: 6px; background: #253039;
        }
        .vr-step.done { color: var(--vr-green); }
        .vr-step.done:before { background: var(--vr-green); }
        .vr-step.active { color: var(--vr-orange); }
        .vr-step.active:before {
          background: var(--vr-orange);
          box-shadow: 0 0 0 3px var(--vr-bg), 0 0 12px #ff690066;
        }

        /* Stats */
        .vr-stats {
          display: flex; gap: 10px; padding: 16px 20px 0;
        }
        .vr-stat {
          flex: 1; background: var(--vr-card);
          border: 1px solid var(--vr-border);
          border-radius: 10px; padding: 12px 10px;
          text-align: center;
        }
        .vr-stat-dot {
          width: 10px; height: 10px; border-radius: 50%;
          margin: 0 auto 6px;
        }
        .vr-stat-dot.ok     { background: var(--vr-green); }
        .vr-stat-dot.light  { background: var(--vr-orange); }
        .vr-stat-dot.severe { background: var(--vr-red); }
        .vr-stat b   { display: block; font-size: 20px; font-weight: 700; line-height: 1; }
        .vr-stat span { font-size: 10px; color: var(--vr-muted); margin-top: 2px; display: block; }

        /* Total (fluxo legado apenas) */
        .vr-total {
          margin: 12px 20px 0;
          background: var(--vr-card);
          border: 1px solid var(--vr-border);
          border-radius: 10px;
          padding: 14px 16px;
          display: flex; align-items: center; justify-content: space-between;
        }
        .vr-total-label { font-size: 12px; color: var(--vr-muted); }
        .vr-total-value { font-size: 22px; font-weight: 700; color: var(--vr-orange); }

        /* Estado geral do veículo (novo fluxo) */
        .vr-condition {
          margin: 16px 20px 0;
          background: var(--vr-card);
          border: 1px solid var(--vr-border);
          border-radius: 10px;
          padding: 14px 16px;
        }
        .vr-condition-title {
          font-size: 12px; font-weight: 600; color: var(--vr-muted);
          text-transform: uppercase; letter-spacing: .06em;
          margin-bottom: 10px;
        }
        .vr-condition-opts {
          display: grid; grid-template-columns: 1fr 1fr; gap: 8px;
        }
        .vr-condition-opt {
          border: 1px solid var(--vr-border); border-radius: 8px;
          padding: 10px 12px; background: var(--vr-bg);
          color: var(--vr-muted); font-size: 13px; font-weight: 500;
          cursor: pointer; text-align: left; font-family: inherit;
          transition: border-color .15s, color .15s;
        }
        .vr-condition-opt:hover { border-color: #444; color: var(--vr-text); }
        .vr-condition-opt.active {
          border-color: var(--vr-orange); color: var(--vr-text);
          background: #1a0d00;
        }
        .vr-condition-opt.full { grid-column: 1 / -1; }
        .vr-notes {
          margin-top: 10px;
        }
        .vr-notes textarea {
          width: 100%; border: 1px solid var(--vr-border); border-radius: 8px;
          background: var(--vr-bg); color: var(--vr-text);
          padding: 10px 12px; font-family: inherit; font-size: 13px;
          resize: vertical; min-height: 72px; outline: none;
          box-sizing: border-box;
        }
        .vr-notes textarea:focus { border-color: #444; }
        .vr-notes-label {
          font-size: 11px; color: var(--vr-muted); margin-bottom: 6px; display: block;
        }
        .vr-notes-label.required { color: var(--vr-orange); }

        /* Seção */
        .vr-section { padding: 20px 20px 0; }
        .vr-section-title {
          font-size: 11px; font-weight: 600; letter-spacing: .08em;
          text-transform: uppercase; color: var(--vr-muted);
          margin-bottom: 10px;
        }

        /* Lista de painéis */
        .vr-list { display: flex; flex-direction: column; gap: 8px; }
        .vr-item {
          background: var(--vr-card);
          border: 1px solid var(--vr-border);
          border-radius: 10px;
          padding: 12px 14px;
          display: flex; align-items: center; gap: 12px;
        }
        .vr-item-dot {
          width: 10px; height: 10px; border-radius: 50%;
          flex-shrink: 0;
        }
        .vr-item-dot.ok     { background: var(--vr-green); }
        .vr-item-dot.light  { background: var(--vr-orange); }
        .vr-item-dot.severe { background: var(--vr-red); }
        .vr-item-dot.none   { background: var(--vr-gray); border: 2px dashed #555; width: 8px; height: 8px; }
        .vr-item-name { flex: 1; font-size: 13px; font-weight: 500; }
        .vr-item-right { display: flex; flex-direction: column; align-items: flex-end; gap: 3px; }
        .vr-item-badge {
          font-size: 10px; font-weight: 600; padding: 3px 8px;
          border-radius: 20px; white-space: nowrap;
        }
        .vr-item-badge.ok     { background: #1D9E7520; color: var(--vr-green); }
        .vr-item-badge.light  { background: #FF6B0020; color: var(--vr-orange); }
        .vr-item-badge.severe { background: #E24B4A20; color: var(--vr-red); }
        .vr-item-badge.none   { background: #2a2a2a; color: var(--vr-muted); }
        .vr-item-price {
          font-size: 13px; font-weight: 700;
          min-width: 50px; text-align: right;
          color: var(--vr-text);
        }
        .vr-item-price.zero { color: var(--vr-muted); }
        .vr-item-dent {
          font-size: 10px; color: var(--vr-muted);
        }
        .vr-item-dent span { color: var(--vr-orange); font-weight: 600; }

        /* Revision note banner */
        .vr-revision-note {
          margin: 12px 16px; padding: 12px 14px;
          background: #2a1a0a; border: 1px solid #FF6B00;
          border-radius: 10px; font-size: 13px; line-height: 1.5;
        }
        .vr-revision-note strong {
          display: block; color: var(--vr-orange); margin-bottom: 4px; font-size: 12px;
          text-transform: uppercase; letter-spacing: .04em;
        }
        .vr-revision-note p { margin: 0; color: var(--vr-text); }

        /* Flash */
        .vr-flash {
          position: fixed; bottom: 120px; left: 50%; transform: translateX(-50%);
          background: #E24B4A; color: #fff;
          padding: 10px 20px; border-radius: 20px;
          font-size: 13px; z-index: 100;
        }

        /* Bottom */
        .vr-bottom {
          position: fixed; bottom: 0; left: 50%;
          transform: translateX(-50%);
          width: 100%; max-width: 430px;
          padding: 12px 16px 24px;
          background: linear-gradient(to top, var(--vr-bg) 80%, transparent);
        }
        .vr-btn-finalizar {
          width: 100%; padding: 16px;
          background: var(--vr-orange); color: #fff;
          border: none; border-radius: 14px;
          font-size: 16px; font-weight: 700; cursor: pointer;
          transition: opacity .15s;
        }
        .vr-btn-finalizar:disabled { opacity: .5; cursor: not-allowed; }
        .vr-btn-finalizar.done {
          background: var(--vr-green);
        }
        .vr-btn-voltar {
          width: 100%; padding: 16px;
          background: none; color: var(--vr-muted);
          border: 1px solid var(--vr-border); border-radius: 14px;
          font-size: 15px; font-weight: 600; cursor: pointer; margin-top: 8px;
        }
        .vr-btn-voltar:hover { background: var(--vr-card); }
      `}</style>

      <div className="vr-wrap">

        {/* Header */}
        <header className="vr-header">
          <button className="vr-back" onClick={() => router.back()}>←</button>
          <div className="vr-headinfo">
            <h1>{vehicleLabel}</h1>
            <small>Revisão da avaliação</small>
          </div>
        </header>

        {/* Stepper */}
        <div className="vr-flow">
          {STEPS.map((step, i) => {
            const cls = i < stepIdx ? 'done' : i === stepIdx ? 'active' : ''
            return (
              <div key={step} className={`vr-step${cls ? ' ' + cls : ''}`}>
                {step}
              </div>
            )
          })}
        </div>

        {/* Motivo de devolução */}
        {isRevisionRequested && revisionNote && (
          <div className="vr-revision-note">
            <strong>Motivo da devolução</strong>
            <p>{revisionNote}</p>
          </div>
        )}

        {/* Stats */}
        <div className="vr-stats">
          <div className="vr-stat">
            <div className="vr-stat-dot ok" />
            <b>{okCount}</b>
            <span>Sem dano</span>
          </div>
          <div className="vr-stat">
            <div className="vr-stat-dot light" />
            <b>{lightCount}</b>
            <span>Dano leve</span>
          </div>
          <div className="vr-stat">
            <div className="vr-stat-dot severe" />
            <b>{severeCount}</b>
            <span>Médio/grave</span>
          </div>
        </div>

        {/* Total ¥ — somente fluxo legado */}
        {!pricingDelegated && (
          <div className="vr-total">
            <span className="vr-total-label">Total do orçamento</span>
            <span className="vr-total-value">{fmtPrice(total)}</span>
          </div>
        )}

        {/* Estado geral do veículo — novo fluxo */}
        {pricingDelegated && (
          <div className="vr-condition">
            <p className="vr-condition-title">Estado geral do veículo</p>
            <div className="vr-condition-opts">
              {CONDITION_OPTIONS.map(opt => (
                <button
                  key={opt.value}
                  className={`vr-condition-opt${opt.value === 'nao_avaliado' ? ' full' : ''}${vehicleCondition === opt.value ? ' active' : ''}`}
                  onClick={() => setVehicleCondition(opt.value)}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            {vehicleCondition === 'nao_avaliado' && (
              <div className="vr-notes">
                <span className={`vr-notes-label${vehicleNotes.trim() === '' ? ' required' : ''}`}>
                  Observações (obrigatório)
                </span>
                <textarea
                  placeholder="Descreva o motivo pelo qual não foi possível avaliar…"
                  value={vehicleNotes}
                  onChange={e => setVehicleNotes(e.target.value)}
                />
              </div>
            )}
            {vehicleCondition !== '' && vehicleCondition !== 'nao_avaliado' && (
              <div className="vr-notes">
                <span className="vr-notes-label">Observações (opcional)</span>
                <textarea
                  placeholder="Observações adicionais…"
                  value={vehicleNotes}
                  onChange={e => setVehicleNotes(e.target.value)}
                />
              </div>
            )}
          </div>
        )}

        {/* Painéis avaliados */}
        {evaluated.length > 0 && (
          <section className="vr-section">
            <p className="vr-section-title">
              Painéis avaliados ({evaluated.length})
            </p>
            <div className="vr-list">
              {evaluated
                .sort((a, b) => {
                  const order: Record<PanelState, number> = { severe: 0, light: 1, ok: 2 }
                  return order[a.state] - order[b.state]
                })
                .map(panel => (
                  <div key={panel.id} className="vr-item">
                    <div className={`vr-item-dot ${panel.state}`} />
                    <span className="vr-item-name">{panel.name}</span>
                    <div className="vr-item-right">
                      <span className={`vr-item-badge ${panel.state}`}>
                        {panel.state === 'ok'     && 'Sem dano'}
                        {panel.state === 'light'  && 'Dano leve'}
                        {panel.state === 'severe' && 'Médio/grave'}
                      </span>
                      {/* Novo fluxo: mostrar contagem de amassados */}
                      {pricingDelegated && panel.state !== 'ok' && (panel.dentCount > 0 || panel.pressLine) && (
                        <span className="vr-item-dent">
                          {panel.dentCount > 0 && <span>{panel.dentCount}×</span>}
                          {panel.pressLine && ' ✦ linha de pressão'}
                        </span>
                      )}
                      {/* Fluxo legado: mostrar preço */}
                      {!pricingDelegated && (
                        <span className={`vr-item-price${panel.price === 0 ? ' zero' : ''}`}>
                          {fmtPrice(panel.price)}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </section>
        )}

        {/* Painéis não avaliados */}
        {unevaluated.length > 0 && (
          <section className="vr-section">
            <p className="vr-section-title">
              Não avaliados ({unevaluated.length})
            </p>
            <div className="vr-list">
              {unevaluated.map(id => (
                <div key={id} className="vr-item">
                  <div className="vr-item-dot none" />
                  <span className="vr-item-name">{PANEL_NAMES[id] ?? id}</span>
                  <div className="vr-item-right">
                    <span className="vr-item-badge none">Pendente</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

      </div>

      {/* Flash de erro */}
      {flash && <div className="vr-flash">{flash}</div>}

      {/* Botões fixos */}
      <div className="vr-bottom">
        {isAlreadyReviewed ? (
          <button className="vr-btn-finalizar done" disabled>
            ✓ {pricingDelegated ? 'Avaliação enviada' : 'Enviado para revisão'}
          </button>
        ) : (
          <button
            className="vr-btn-finalizar"
            onClick={handleFinalizar}
            disabled={isPending}
          >
            {isPending
              ? 'Enviando…'
              : pricingDelegated
                ? (isRevisionRequested ? 'Reenviar avaliação →' : 'Enviar avaliação →')
                : (isRevisionRequested ? 'Reenviar orçamento →' : 'Finalizar orçamento →')}
          </button>
        )}
        <button className="vr-btn-voltar" onClick={() => router.back()}>
          ← Voltar ao mapa
        </button>
      </div>
    </>
  )
}
