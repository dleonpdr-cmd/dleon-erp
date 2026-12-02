'use client'

/**
 * Barra de revisão exibida no topo da página /estimativas/[id]
 * quando approval_status === 'submitted'.
 *
 * Permite ao escritório (admin/supervisor com acesso) aprovar ou
 * devolver o orçamento. A decisão é delegada às Server Actions de
 * lib/estimativa-review.ts que chamam funções SECURITY DEFINER no banco.
 */

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { approveEstimate, returnEstimate } from '@/lib/estimativa-review'

// ─── Tipos ────────────────────────────────────────────────────────────────────

interface Props {
  documentId: string
  submissionVersion: number
  approvalStatus: string
  pricingDelegated?: boolean  // true = fluxo sem preço (016); oculta Aprovar
  canDecide: boolean          // admin ou supervisor com vínculo na operação
  responsibleName: string | null
  hasResponsible: boolean
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const STATUS_LABEL: Record<string, { label: string; color: string }> = {
  draft:              { label: 'Rascunho',         color: '#888'    },
  pending:            { label: 'Pendente',          color: '#888'    },
  submitted:          { label: 'Aguardando revisão', color: '#FF6B00' },
  revision_requested: { label: 'Aguardando correção', color: '#E24B4A' },
  approved:           { label: 'Aprovado',          color: '#1D9E75' },
  issued:             { label: 'Emitido',           color: '#1D9E75' },
  sent:               { label: 'Enviado',           color: '#1D9E75' },
  pricing_pending:    { label: 'Em precificação',   color: '#888'    },
}

// ─── Componente ───────────────────────────────────────────────────────────────

export default function EstimativaReviewBar({
  documentId,
  submissionVersion,
  approvalStatus,
  pricingDelegated = false,
  canDecide,
  responsibleName,
  hasResponsible,
}: Props) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [showReturnModal, setShowReturnModal] = useState(false)
  const [returnNote, setReturnNote] = useState('')
  const [flash, setFlash] = useState<{ msg: string; ok: boolean } | null>(null)

  const statusInfo = STATUS_LABEL[approvalStatus] ?? { label: approvalStatus, color: '#888' }
  const isSubmitted = approvalStatus === 'submitted'
  const isPricingPending = approvalStatus === 'pricing_pending'
  // submitted + pricing_delegated=true → aguardando precificação; Aprovar não disponível
  const isSubmittedForPricing = isSubmitted && pricingDelegated

  function showFlash(msg: string, ok: boolean) {
    setFlash({ msg, ok })
    setTimeout(() => setFlash(null), 4000)
  }

  function handleApprove() {
    startTransition(async () => {
      const { error } = await approveEstimate(documentId, submissionVersion)
      if (error) {
        showFlash('Erro: ' + error, false)
      } else {
        showFlash('Orçamento aprovado.', true)
        router.refresh()
      }
    })
  }

  function handleReturn() {
    if (!returnNote.trim()) {
      showFlash('O motivo é obrigatório.', false)
      return
    }
    if (returnNote.trim().length > 500) {
      showFlash(`Motivo muito longo (${returnNote.trim().length}/500 caracteres).`, false)
      return
    }
    startTransition(async () => {
      const { error } = await returnEstimate(documentId, submissionVersion, returnNote)
      if (error) {
        showFlash('Erro: ' + error, false)
      } else {
        setShowReturnModal(false)
        setReturnNote('')
        showFlash('Orçamento devolvido para correção.', true)
        router.refresh()
      }
    })
  }

  return (
    <>
      <style>{`
        .erb-wrap {
          border-bottom: 1px solid #E5E7EB;
          background: #fff;
          padding: 12px 24px;
          display: flex;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }

        .erb-status {
          display: flex; align-items: center; gap: 8px; flex: 1; min-width: 200px;
        }
        .erb-dot {
          width: 10px; height: 10px; border-radius: 50%; flex-shrink: 0;
        }
        .erb-status-label {
          font-size: 13px; font-weight: 600; color: #111;
        }
        .erb-responsible {
          font-size: 12px; color: #6B7280; margin-top: 1px;
        }

        .erb-actions {
          display: flex; gap: 8px; flex-wrap: wrap;
        }

        .erb-btn {
          padding: 7px 16px; border-radius: 8px;
          font-size: 13px; font-weight: 600; cursor: pointer;
          border: none; transition: opacity .15s;
        }
        .erb-btn:disabled { opacity: .5; cursor: not-allowed; }
        .erb-btn.approve { background: #1D9E75; color: #fff; }
        .erb-btn.approve:not(:disabled):hover { opacity: .85; }
        .erb-btn.return  { background: #FEE2E2; color: #B91C1C; }
        .erb-btn.return:not(:disabled):hover  { background: #FECACA; }

        .erb-warn {
          font-size: 12px; padding: 6px 12px;
          background: #FFF7ED; border: 1px solid #FED7AA;
          border-radius: 6px; color: #92400E;
        }

        .erb-pricing-notice {
          font-size: 12px; padding: 7px 14px;
          background: #F3F4F6; border: 1px solid #D1D5DB;
          border-radius: 6px; color: #374151;
          display: flex; align-items: center; gap: 6px;
        }

        .erb-flash {
          position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%);
          padding: 10px 20px; border-radius: 20px;
          font-size: 13px; font-weight: 600; z-index: 1000;
          pointer-events: none;
        }
        .erb-flash.ok  { background: #1D9E75; color: #fff; }
        .erb-flash.err { background: #E24B4A; color: #fff; }

        /* Modal */
        .erb-overlay {
          position: fixed; inset: 0; background: rgba(0,0,0,.45); z-index: 200;
          display: flex; align-items: center; justify-content: center; padding: 16px;
        }
        .erb-modal {
          background: #fff; border-radius: 16px; padding: 24px;
          width: 100%; max-width: 440px; box-shadow: 0 20px 60px rgba(0,0,0,.2);
        }
        .erb-modal h3 {
          margin: 0 0 8px; font-size: 17px; font-weight: 700; color: #111;
        }
        .erb-modal p {
          margin: 0 0 16px; font-size: 13px; color: #6B7280;
        }
        .erb-modal textarea {
          width: 100%; border: 1px solid #D1D5DB; border-radius: 10px;
          padding: 10px 12px; font-size: 14px; resize: vertical;
          min-height: 100px; box-sizing: border-box;
          font-family: inherit;
        }
        .erb-modal textarea:focus { outline: 2px solid #E24B4A; border-color: transparent; }
        .erb-modal-count {
          font-size: 11px; color: #9CA3AF; text-align: right; margin-top: 4px;
        }
        .erb-modal-actions {
          display: flex; gap: 8px; justify-content: flex-end; margin-top: 16px;
        }
        .erb-modal-cancel {
          padding: 8px 16px; border-radius: 8px; border: 1px solid #D1D5DB;
          background: #fff; color: #374151; font-size: 13px; font-weight: 600;
          cursor: pointer;
        }
        .erb-modal-cancel:hover { background: #F9FAFB; }
        .erb-modal-send {
          padding: 8px 16px; border-radius: 8px; border: none;
          background: #E24B4A; color: #fff; font-size: 13px; font-weight: 700;
          cursor: pointer;
        }
        .erb-modal-send:disabled { opacity: .5; cursor: not-allowed; }
        .erb-modal-send:not(:disabled):hover { opacity: .85; }
      `}</style>

      {/* ── Barra principal ── */}
      <div className="erb-wrap">
        <div className="erb-status">
          <div className="erb-dot" style={{ background: statusInfo.color }} />
          <div>
            <div className="erb-status-label">{statusInfo.label}</div>
            {responsibleName && (
              <div className="erb-responsible">Responsável: {responsibleName}</div>
            )}
          </div>
        </div>

        {/* Aviso: sem responsável (admin vê) */}
        {!hasResponsible && canDecide && isSubmitted && (
          <div className="erb-warn">
            ⚠ Sem responsável definido — atribua um técnico antes de devolver.
          </div>
        )}

        {/* Banner: submitted + pricing_delegated=true (aguarda precificação pelo escritório) */}
        {isSubmittedForPricing && canDecide && (
          <div className="erb-pricing-notice">
            ⏳ Avaliação recebida — precificação pelo escritório temporariamente indisponível nesta
            versão do app. É possível devolver para correção. Aguarde o novo app para definir os valores.
          </div>
        )}

        {/* Banner: pricing_pending (precificação já iniciada — versão de rollback) */}
        {isPricingPending && (
          <div className="erb-pricing-notice">
            ⏳ Avaliação em precificação — funcionalidade temporariamente indisponível nesta versão do
            app. Status, valores e histórico estão preservados no banco. Aguarde o novo app.
          </div>
        )}

        {/* Botões de decisão — Aprovar só para fluxo legado (pricing_delegated=false) */}
        {isSubmitted && canDecide && (
          <div className="erb-actions">
            {!pricingDelegated && (
              <button
                className="erb-btn approve"
                onClick={handleApprove}
                disabled={isPending}
              >
                {isPending ? 'Aguarde…' : '✓ Aprovar'}
              </button>
            )}
            <button
              className="erb-btn return"
              onClick={() => setShowReturnModal(true)}
              disabled={isPending}
            >
              ↩ Devolver
            </button>
          </div>
        )}
      </div>

      {/* ── Modal de devolução ── */}
      {showReturnModal && (
        <div
          className="erb-overlay"
          onClick={e => { if (e.target === e.currentTarget) setShowReturnModal(false) }}
        >
          <div className="erb-modal">
            <h3>Devolver para correção</h3>
            <p>Descreva o que deve ser corrigido. O técnico verá este motivo antes de reenviar.</p>
            <textarea
              value={returnNote}
              onChange={e => setReturnNote(e.target.value)}
              placeholder="Ex.: Dano no teto não foi incluído no orçamento."
              maxLength={500}
              autoFocus
            />
            <div className="erb-modal-count">
              {returnNote.length}/500 caracteres
            </div>
            <div className="erb-modal-actions">
              <button
                className="erb-modal-cancel"
                onClick={() => setShowReturnModal(false)}
                disabled={isPending}
              >
                Cancelar
              </button>
              <button
                className="erb-modal-send"
                onClick={handleReturn}
                disabled={isPending || !returnNote.trim()}
              >
                {isPending ? 'Enviando…' : 'Devolver'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Flash ── */}
      {flash && (
        <div className={`erb-flash ${flash.ok ? 'ok' : 'err'}`}>
          {flash.msg}
        </div>
      )}
    </>
  )
}
