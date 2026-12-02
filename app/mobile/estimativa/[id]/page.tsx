import { createSupabaseServerClient } from '@/lib/supabase/server'
import { checkEstimativaAccess } from '@/lib/mobile-estimativa-auth'
import { notFound } from 'next/navigation'
import VehicleMap from '@/components/mobile/VehicleMap'

export default async function EstimativaMobilePage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  // Autorização: técnico com permissão e vínculo ativo com a operação
  const auth = await checkEstimativaAccess(id)
  if (!auth.authorized) notFound()

  const supabase = await createSupabaseServerClient()

  // Busca documento com case e vehicle
  const { data: doc, error } = await supabase
    .from('documents')
    .select(`
      id,
      doc_number,
      approval_status,
      submission_version,
      pricing_delegated,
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

  // Busca itens do VehicleMap (source_type = 'mobile_estimate')
  const { data: items } = await supabase
    .from('document_items')
    .select('part_id, damage_level, unit_price, dent_count, press_line')
    .eq('document_id', id)
    .eq('source_type', 'mobile_estimate')

  // Monta labels
  const c = doc.cases as any
  const v = c?.vehicles as any
  const vehicleLabel = v
    ? `${v.plate ?? c?.case_number ?? '—'} · ${v.make} ${v.model}`
    : `Doc ${doc.doc_number}`
  const op = doc.operations as any
  const operationLabel = op?.name ?? '—'

  return (
    <VehicleMap
      documentId={id}
      initialItems={(items ?? []) as Array<{
        part_id: string
        damage_level: string | null
        unit_price: number
        dent_count?: number | null
        press_line?: boolean | null
      }>}
      vehicleLabel={vehicleLabel}
      operationLabel={operationLabel}
      approvalStatus={doc.approval_status ?? 'draft'}
      submissionVersion={(doc as any).submission_version ?? 0}
      pricingDelegated={(doc as any).pricing_delegated ?? false}
    />
  )
}
