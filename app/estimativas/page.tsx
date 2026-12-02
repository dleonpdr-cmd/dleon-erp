import { redirect } from 'next/navigation'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { getOfficeAccess } from '@/lib/estimativa-access'
import Link from 'next/link'
import AppShell from '@/components/AppShell'

/** Merge de duas listas já ordenadas pelo mesmo comparador — O(n+m). */
function mergeSorted<T>(a: T[], b: T[], cmp: (x: T, y: T) => number): T[] {
  const r: T[] = []
  let i = 0, j = 0
  while (i < a.length && j < b.length) {
    cmp(a[i], b[j]) <= 0 ? r.push(a[i++]) : r.push(b[j++])
  }
  return r.concat(a.slice(i), b.slice(j))
}

/** submitted_at ASC NULLS LAST, desempate por id ASC */
const cmpAguardando = (a: any, b: any): number => {
  if (!a.submitted_at && !b.submitted_at) return a.id < b.id ? -1 : 1
  if (!a.submitted_at) return 1
  if (!b.submitted_at) return -1
  if (a.submitted_at !== b.submitted_at) return a.submitted_at < b.submitted_at ? -1 : 1
  return a.id < b.id ? -1 : 1
}

/** created_at DESC, desempate por id DESC */
const cmpTodos = (a: any, b: any): number => {
  if (a.created_at !== b.created_at) return a.created_at > b.created_at ? -1 : 1
  return a.id > b.id ? -1 : 1
}

export default async function EstimativasPage({
  searchParams,
}: {
  searchParams: Promise<{ filtro?: string }>
}) {
  const { filtro } = await searchParams
  const aguardando = filtro === 'aguardando'

  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  // ── Autorização ──────────────────────────────────────────────────────────
  const access = await getOfficeAccess(user.id)
  if (access.role === 'denied') redirect('/acesso-negado')

  // ── Buscar documentos ────────────────────────────────────────────────────
  // Regra: documents.operation_id tem prioridade; cases.operation_id é fallback.
  //
  // Para supervisor: duas queries paralelas sem case_id na URL:
  //   Q1 — operation_id IN (opIds)         — op direta
  //   Q2 — operation_id IS NULL            — sem op direta
  //         JOIN cases!inner               — inner join server-side (só op IDs na URL)
  //         WHERE cases.operation_id IN () — fallback pelo case
  // Merge + sort em JS (duas queries independentes não podem ser ordenadas no banco).
  //
  // Falha de consulta é tratada separadamente de fila vazia.

  const SEL = 'id, doc_number, doc_status, approval_status, pricing_delegated, total_amount, created_at, submitted_at, operation_id, case_id, customers(name), vehicles(make, model)'

  let docs: any[] = []

  if (access.role === 'supervisor') {
    if (access.opIds.length === 0) {
      // Sem operações autorizadas — fila vazia (não é erro de consulta)
      docs = []
    } else {
      // Q1: docs com operation_id direta — ordenados no banco
      let q1 = supabase
        .from('documents')
        .select(`${SEL}, cases(case_number, operation_id)`)
        .eq('doc_type', 'estimate')
        .in('operation_id', access.opIds)
      if (aguardando) {
        q1 = q1.in('approval_status', ['submitted', 'pricing_pending'])
          .order('submitted_at', { ascending: true, nullsFirst: false })
          .order('id',           { ascending: true })
      } else {
        q1 = q1.order('created_at', { ascending: false }).order('id', { ascending: false })
      }

      // Q2: docs sem op direta; case vinculado via inner join — apenas op IDs na URL
      let q2 = supabase
        .from('documents')
        .select(`${SEL}, cases!inner(case_number, operation_id)`)
        .eq('doc_type', 'estimate')
        .is('operation_id', null)
        .filter('cases.operation_id', 'in', `(${access.opIds.join(',')})`)
      if (aguardando) {
        q2 = q2.in('approval_status', ['submitted', 'pricing_pending'])
          .order('submitted_at', { ascending: true, nullsFirst: false })
          .order('id',           { ascending: true })
      } else {
        q2 = q2.order('created_at', { ascending: false }).order('id', { ascending: false })
      }

      const [{ data: d1, error: err1 }, { data: d2, error: err2 }] = await Promise.all([q1, q2])

      // Falha de consulta ≠ fila vazia
      if (err1 || err2) {
        throw new Error(`Erro ao buscar orçamentos: ${(err1 ?? err2)!.message}`)
      }

      // Merge de listas já ordenadas — mantém a ordem global sem re-ordenar
      docs = mergeSorted(d1 ?? [], d2 ?? [], aguardando ? cmpAguardando : cmpTodos)
    }
  } else {
    // Admin: query única, sort e filtro inteiramente no banco
    let q = supabase
      .from('documents')
      .select(`${SEL}, cases(case_number, operation_id)`)
      .eq('doc_type', 'estimate')
    if (aguardando) {
      q = q.in('approval_status', ['submitted', 'pricing_pending'])
        .order('submitted_at', { ascending: true, nullsFirst: false })
    } else {
      q = q.order('created_at', { ascending: false })
    }
    const { data, error } = await q
    if (error) throw new Error(`Erro ao buscar orçamentos: ${error.message}`)
    docs = data ?? []
  }

  // ── UI ───────────────────────────────────────────────────────────────────
  const docStatusColor: Record<string, string> = {
    draft: '#888', issued: '#1D9E75', cancelled: '#ef4444',
  }
  const docStatusLabel: Record<string, string> = {
    draft: 'Rascunho', issued: '発行済み', cancelled: 'Cancelado',
  }
  const approvalColor: Record<string, string> = {
    submitted:          '#FF6B00',
    pricing_pending:    '#a259ff',
    approved:           '#1D9E75',
    rejected:           '#ef4444',
    revision_requested: '#F59E0B',
    returned:           '#E24B4A',
  }
  const approvalLabel: Record<string, string> = {
    submitted:          '⏳ Aguardando revisão',
    pricing_pending:    '¥ Em precificação',
    approved:           '✓ Aprovado',
    rejected:           '✗ Rejeitado',
    revision_requested: '↩ Revisão solicitada',
    returned:           '↩ Devolvido',
  }

  const btnBase: React.CSSProperties = {
    padding: '6px 14px', borderRadius: '8px', fontSize: '12px',
    fontWeight: 500, cursor: 'pointer', border: '1px solid #2A2A2A',
    textDecoration: 'none', display: 'inline-block',
  }
  const btnActive: React.CSSProperties = {
    ...btnBase, background: '#FF6B00', color: '#fff', borderColor: '#FF6B00',
  }
  const btnIdle: React.CSSProperties = {
    ...btnBase, background: 'transparent', color: '#888',
  }

  return (
    <AppShell userEmail={user.email}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
        <div>
          <h1 style={{ fontSize: '20px', fontWeight: '500' }}>見積書</h1>
          <p style={{ fontSize: '12px', color: '#555', marginTop: '4px' }}>{(docs ?? []).length} documento(s)</p>
        </div>
        {/* Filtros */}
        <div style={{ display: 'flex', gap: '8px' }}>
          <Link href="/estimativas" style={!aguardando ? btnActive : btnIdle}>
            Todos
          </Link>
          <Link href="/estimativas?filtro=aguardando" style={aguardando ? btnActive : btnIdle}>
            ⏳ Aguardando revisão
          </Link>
        </div>
      </div>

      <div style={{ background: '#141414', border: '1px solid #2A2A2A', borderRadius: '10px', overflow: 'hidden' }}>
        <div style={{
          display: 'grid',
          gridTemplateColumns: aguardando ? '1.2fr 1.4fr 1fr 90px 160px 90px' : '1.4fr 1.4fr 1fr 90px 90px 80px',
          padding: '10px 16px', background: '#1A1A1A', borderBottom: '1px solid #2A2A2A',
        }}>
          {(aguardando
            ? ['番号', 'Cliente', 'Veículo', 'Total', 'Situação', 'Enviado em']
            : ['番号', 'Cliente', 'Caso', 'Total', 'Status', 'Data']
          ).map(h => (
            <span key={h} style={{ fontSize: '11px', fontWeight: '500', color: '#555' }}>{h}</span>
          ))}
        </div>

        {(docs ?? []).length > 0 ? (docs ?? []).map((d: any) => {
          const veiculoLabel = [d.vehicles?.make, d.vehicles?.model].filter(Boolean).join(' ') || '—'
          const dataExib = aguardando
            ? (d.submitted_at ? new Date(d.submitted_at).toLocaleDateString('pt-BR') : '—')
            : new Date(d.created_at).toLocaleDateString('pt-BR')

          return (
            <Link
              key={d.id}
              href={`/estimativas/${d.id}`}
              style={{
                display: 'grid',
                gridTemplateColumns: aguardando ? '1.2fr 1.4fr 1fr 90px 160px 90px' : '1.4fr 1.4fr 1fr 90px 90px 80px',
                padding: '12px 16px', borderBottom: '1px solid #1A1A1A',
                alignItems: 'center', textDecoration: 'none', color: 'inherit',
              }}
            >
              <div style={{ fontFamily: 'monospace', fontSize: '11px', color: '#FF6B00' }}>{d.doc_number}</div>
              <div style={{ fontSize: '13px' }}>{d.customers?.name ?? '—'}</div>
              <div style={{ fontSize: '12px', color: '#888' }}>
                {aguardando ? veiculoLabel : (d.cases?.case_number ?? '—')}
              </div>
              <div style={{ fontSize: '13px', fontWeight: '500' }}>
                {d.pricing_delegated && ['submitted', 'pricing_pending'].includes(d.approval_status) ? (
                  <span style={{ color: '#a259ff' }}>— A definir</span>
                ) : d.pricing_delegated && d.approval_status === 'approved' && Number(d.total_amount) === 0 ? (
                  <span style={{ color: '#888' }}>¥0 (isento)</span>
                ) : (
                  <span style={{ color: '#FF6B00' }}>¥{Number(d.total_amount).toLocaleString('ja-JP')}</span>
                )}
              </div>
              <div>
                {aguardando ? (
                  <span style={{
                    fontSize: '11px', padding: '3px 10px', borderRadius: '10px',
                    background: `${approvalColor[d.approval_status] ?? '#888'}22`,
                    color: approvalColor[d.approval_status] ?? '#888',
                    whiteSpace: 'nowrap',
                  }}>
                    {approvalLabel[d.approval_status] ?? d.approval_status}
                  </span>
                ) : (
                  <span style={{
                    fontSize: '11px', padding: '3px 10px', borderRadius: '10px',
                    background: `${docStatusColor[d.doc_status] ?? '#888'}22`,
                    color: docStatusColor[d.doc_status] ?? '#888',
                  }}>
                    {docStatusLabel[d.doc_status] ?? d.doc_status}
                  </span>
                )}
              </div>
              <div style={{ fontSize: '11px', color: '#555' }}>{dataExib}</div>
            </Link>
          )
        }) : (
          <div style={{ padding: '40px', textAlign: 'center', color: '#555', fontSize: '13px' }}>
            {aguardando ? 'Nenhum orçamento aguardando revisão.' : 'Nenhuma 見積書 criada ainda.'}
          </div>
        )}
      </div>
    </AppShell>
  )
}
