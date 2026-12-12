import { redirect, notFound } from 'next/navigation'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { getUsuarioPerfil } from '@/lib/auth'
import { getWorkOrder } from '@/app/api/work-orders/actions'
import MobileWOSimples from '@/components/mobile/MobileWOSimples'

const OFFICE_PERFIS = new Set(['admin', 'staff', 'orcamentista'])

export default async function MobileWOPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const { user, perfil, ativo } = await getUsuarioPerfil()
  if (!ativo) redirect('/acesso-negado')

  const supabase = await createSupabaseServerClient()

  const wo = await getWorkOrder(id)
  if (!wo) notFound()

  // Esta rota só serve o modo simples; modo detalhado vai para /work-orders/[id]
  if (wo.tracking_mode !== 'simple') {
    redirect(`/work-orders/${id}`)
  }

  // ── Autorização: escritório → sempre autorizado; técnico → exige vínculo ativo ──
  if (OFFICE_PERFIS.has(perfil)) {
    return <MobileWOSimples key={wo.status} wo={wo} />
  }

  if (perfil !== 'tecnico') notFound()

  // Técnico: exige cadastro + membership ativo na operação do WO
  const { data: tech } = await supabase
    .from('technicians')
    .select('id')
    .eq('user_id', user.id)
    .single()
  if (!tech) notFound()

  const { data: caseRow } = await supabase
    .from('cases')
    .select('operation_id')
    .eq('id', wo.case_id)
    .single()
  if (!caseRow?.operation_id) notFound()

  const { data: member } = await supabase
    .from('operation_members')
    .select('id')
    .eq('technician_id', tech.id)
    .eq('operation_id', caseRow.operation_id)
    .is('left_at', null)
    .maybeSingle()
  if (!member) notFound()

  return <MobileWOSimples key={wo.status} wo={wo} />
}
