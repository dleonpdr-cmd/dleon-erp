import { createSupabaseServerClient } from '@/lib/supabase/server'
import { checkEstimativaAccess } from '@/lib/mobile-estimativa-auth'
import { notFound } from 'next/navigation'
import VehicleMapRevisao from '@/components/mobile/VehicleMapRevisao'

export default async function RevisaoPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  // Autorização: técnico com permissão e vínculo ativo com a operação
  const auth = await checkEstimativaAccess(id)
  if (!auth.authorized) notFound()

  const supabase = await createSupabaseServerClient()

  const { data: doc, error } = await supabase
    .from('documents')
    .select(`
      id,
      doc_number,
      approval_status,
      submission_version,
      revision_note,
      operation_id,
      case_id,
      cases (
        case_number,
        vehicles ( plate, make, model, year )
      ),
      operations ( name )
    `)
    .eq('id', id)
    .single()

  if (error || !doc) notFound()

  const { data: items } = await supabase
    .from('document_items')
    .select('part_id, part_label, damage_level, unit_price')
    .eq('document_id', id)
    .eq('source_type', 'mobile_estimate')

  const c = doc.cases as any
  const v = c?.vehicles as any
  const vehicleLabel = v
    ? `${v.plate ?? c?.case_number ?? '—'} · ${v.make} ${v.model}`
    : `Doc ${doc.doc_number}`

  return (
    <VehicleMapRevisao
      documentId={id}
      vehicleLabel={vehicleLabel}
      approvalStatus={doc.approval_status ?? 'pending'}
      submissionVersion={(doc as any).submission_version ?? 0}
      revisionNote={(doc as any).revision_note ?? null}
      items={(items ?? []) as Array<{
        part_id: string
        part_label: string | null
        damage_level: string | null
        unit_price: number
      }>}
    />
  )
}
