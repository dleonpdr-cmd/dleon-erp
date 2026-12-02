import { redirect } from 'next/navigation'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { getOfficeAccess, docIsVisible } from '@/lib/estimativa-access'
import EstimativaShell from '@/components/estimativas/EstimativaShell'
import EstimativaReviewBar from '@/components/estimativas/EstimativaReviewBar'

export default async function EstimativaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  // ── Autorização ──────────────────────────────────────────────────────────
  const access = await getOfficeAccess(user.id)
  if (access.role === 'denied') redirect('/acesso-negado')

  // ── Buscar documento com case para fallback de operação ──────────────────
  const { data: doc } = await supabase
    .from('documents')
    .select(`
      *,
      submission_version,
      approval_status,
      revision_note,
      submitted_by,
      submitted_by_assigned_to,
      cases(operation_id)
    `)
    .eq('id', id)
    .single()

  if (!doc) redirect('/estimativas')

  // Resolver operation_id com fallback para o case
  const caseOpId = Array.isArray(doc.cases)
    ? (doc.cases[0]?.operation_id ?? null)
    : ((doc.cases as any)?.operation_id ?? null)

  if (!docIsVisible(access, doc.operation_id ?? null, caseOpId)) {
    redirect('/acesso-negado')
  }

  // ── Determinar se o usuário pode decidir neste orçamento ─────────────────
  // Admin: sempre pode. Supervisor: apenas se tem vínculo ativo com a operação.
  const effectiveOpId = doc.operation_id ?? caseOpId
  const canDecide =
    access.role === 'admin' ||
    (access.role === 'supervisor' &&
      effectiveOpId !== null &&
      access.opIds.includes(effectiveOpId))

  // ── Responsável: submitted_by ?? submitted_by_assigned_to ────────────────
  const responsibleUserId: string | null =
    doc.submitted_by ?? doc.submitted_by_assigned_to ?? null
  const hasResponsible = responsibleUserId !== null

  // Buscar nome do responsável via perfis (display_name ou email)
  let responsibleName: string | null = null
  if (responsibleUserId) {
    const { data: perfil } = await supabase
      .from('perfis')
      .select('display_name, email')
      .eq('id', responsibleUserId)
      .single()
    responsibleName = (perfil as any)?.display_name ?? (perfil as any)?.email ?? null
  }

  // ── Carregar dados complementares ────────────────────────────────────────
  const [itemsRes, customerRes, vehicleRes, casoRes] = await Promise.all([
    supabase.from('document_items').select('*').eq('document_id', id).order('sort_order'),
    doc.customer_id
      ? supabase.from('customers').select('*').eq('id', doc.customer_id).single()
      : Promise.resolve({ data: null, error: null }),
    doc.vehicle_id
      ? supabase.from('vehicles').select('*').eq('id', doc.vehicle_id).single()
      : Promise.resolve({ data: null, error: null }),
    doc.case_id
      ? supabase.from('cases').select('*').eq('id', doc.case_id).single()
      : Promise.resolve({ data: null, error: null }),
  ])

  const meta = (doc.snapshot as { meta?: Record<string, string> } | null)?.meta ?? {}

  return (
    <>
      <EstimativaReviewBar
        documentId={id}
        submissionVersion={(doc as any).submission_version ?? 0}
        approvalStatus={(doc as any).approval_status ?? 'draft'}
        pricingDelegated={(doc as any).pricing_delegated ?? false}
        canDecide={canDecide}
        responsibleName={responsibleName}
        hasResponsible={hasResponsible}
      />
      <EstimativaShell
        doc={doc}
        items={itemsRes.data ?? []}
        customer={customerRes.data}
        vehicle={vehicleRes.data}
        caso={casoRes.data}
        meta={meta}
      />
    </>
  )
}
