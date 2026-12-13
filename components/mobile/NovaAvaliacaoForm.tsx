'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMobileLanguage } from './MobileLanguage'
import { createMobileIndividualEstimate } from '@/app/api/estimativas/actions'

export type CaseOption = { id: string; label: string }

export default function NovaAvaliacaoForm({
  operationId, operationName, cases,
}: { operationId: string; operationName: string; cases: CaseOption[] }) {
  const { t } = useMobileLanguage()
  const router = useRouter()
  const [caseId, setCaseId] = useState('')
  const [error, setError] = useState(false)
  const [pending, start] = useTransition()

  function submit() {
    if (!caseId || pending) return
    setError(false)
    start(async () => {
      const res = await createMobileIndividualEstimate(operationId, caseId)
      if (res.documentId) router.push(`/mobile/estimativa/${res.documentId}`)
      else setError(true)
    })
  }

  return (
    <div style={{ minHeight: '100dvh', background: '#0D0D0D', color: '#E8E8E8', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      <div style={{ padding: '20px 20px 14px', borderBottom: '1px solid #1E1E1E' }}>
        <Link href="/mobile" style={{ color: '#FF8B40', fontSize: 13, textDecoration: 'none' }}>‹ {t('back')}</Link>
        <div style={{ fontSize: 11, color: '#555', textTransform: 'uppercase', letterSpacing: '0.08em', marginTop: 10 }}>{operationName}</div>
        <div style={{ fontSize: 20, fontWeight: 700, color: '#fff' }}>{t('newEvaluation')}</div>
      </div>

      <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {cases.length === 0 ? (
          <div style={{ color: '#888', fontSize: 14 }}>{t('noCasesForEvaluation')}</div>
        ) : (
          <>
            <div style={{ fontSize: 13, color: '#888' }}>{t('newEvaluationHelp')}</div>
            <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12, color: '#888' }}>
              {t('chooseCase')}
              <select
                aria-label={t('chooseCase')}
                value={caseId}
                onChange={e => setCaseId(e.target.value)}
                style={{ background: '#161616', border: '1px solid #2A2A2A', borderRadius: 10, color: '#E8E8E8', padding: '12px 10px', fontSize: 15, minHeight: 44 }}
              >
                <option value="">{t('chooseCasePh')}</option>
                {cases.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </label>
            <button
              onClick={submit}
              disabled={!caseId || pending}
              style={{ background: caseId ? '#FF6B00' : '#2A2A2A', color: '#fff', border: 'none', borderRadius: 10, padding: '14px', fontSize: 15, fontWeight: 600, minHeight: 48, opacity: pending ? 0.6 : 1 }}
            >
              {pending ? t('working') : t('startEvaluation')}
            </button>
            {error && <div role="alert" style={{ color: '#ef4444', fontSize: 13 }}>{t('evaluationError')}</div>}
          </>
        )}
      </div>
    </div>
  )
}
