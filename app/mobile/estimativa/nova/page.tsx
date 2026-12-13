import { redirect } from 'next/navigation'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { resolveCurrentTechnician } from '@/app/api/roles/actions'
import { canCreateEstimateInOperation } from '@/lib/mobile-estimativa-auth'
import NovaAvaliacaoForm, { type CaseOption } from '@/components/mobile/NovaAvaliacaoForm'

export default async function NovaAvaliacaoPage() {
  const ctx = await resolveCurrentTechnician()
  if (!ctx) redirect('/mobile')

  // Validação de acesso no servidor: membro ativo + permissão de avaliação individual
  if (!(await canCreateEstimateInOperation(ctx.operationId))) redirect('/mobile')

  const supabase = await createSupabaseServerClient()
  const { data: cases } = await supabase
    .from('cases')
    .select('id, case_number, vehicles(plate, make, model, year)')
    .eq('operation_id', ctx.operationId)
    .order('created_at', { ascending: false })
    .limit(100)

  // Casos que já têm OS não precisam de nova avaliação
  const ids = (cases ?? []).map((c: any) => c.id)
  const { data: wos } = ids.length
    ? await supabase.from('work_orders').select('case_id').in('case_id', ids).neq('status', 'cancelled')
    : { data: [] as { case_id: string }[] }
  const withWO = new Set((wos ?? []).map((w: any) => w.case_id))

  const options: CaseOption[] = (cases ?? [])
    .filter((c: any) => !withWO.has(c.id))
    .map((c: any) => {
      const v = Array.isArray(c.vehicles) ? c.vehicles[0] : c.vehicles
      const car = v ? [v.year, v.make, v.model].filter(Boolean).join(' ') : ''
      return { id: c.id, label: `${v?.plate ?? c.case_number}${car ? ` · ${car}` : ''}` }
    })

  return <NovaAvaliacaoForm operationId={ctx.operationId} operationName={ctx.operationName} cases={options} />
}
