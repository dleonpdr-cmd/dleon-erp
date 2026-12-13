import { redirect } from 'next/navigation'
import { createSupabaseServerClient } from '@/lib/supabase/server'
import { resolveCurrentTechnician, getMyOperations } from '@/app/api/roles/actions'
import { getOperationQueue, getOperationStepCounts } from '@/app/api/workflow/actions'
import { getSimpleWOQueue } from '@/app/api/work-orders/actions'
import { canCreateEstimateInOperation } from '@/lib/mobile-estimativa-auth'
import MobileSetup from '@/components/mobile/MobileSetup'
import MobileHomePDR from '@/components/mobile/MobileHomePDR'
import MobileHomeInspector from '@/components/mobile/MobileHomeInspector'
import MobileHomeAssembler from '@/components/mobile/MobileHomeAssembler'
import MobileHomeSupervisor from '@/components/mobile/MobileHomeSupervisor'
import MobileHomeSimples from '@/components/mobile/MobileHomeSimples'

export default async function MobilePage() {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  // Resolver contexto do técnico atual
  const ctx = await resolveCurrentTechnician()

  // Sem contexto → mostrar tela de seleção
  if (!ctx) {
    const myOps = await getMyOperations()
    return (
      <MobileSetup
        userEmail={user.email ?? ''}
        myOperations={myOps}
      />
    )
  }

  // Com contexto → verificar modo da operação
  const { data: opData } = await supabase
    .from('operations')
    .select('tracking_mode')
    .eq('id', ctx.operationId)
    .single()

  // Modo simples: mostrar fila de WOs em vez do workflow por etapas
  if (opData?.tracking_mode === 'simple') {
    const woQueue = await getSimpleWOQueue(ctx.operationId)
    const canCreateEstimate = await canCreateEstimateInOperation(ctx.operationId)
    return <MobileHomeSimples ctx={ctx} queue={woQueue} canCreateEstimate={canCreateEstimate} />
  }

  // Com contexto → carregar fila da operação (modo detalhado)
  const queue = await getOperationQueue(ctx.operationId)

  // Filtrar por função ativa
  const ROLE_STEP_TYPES: Record<string, string[]> = {
    pdr_tech:   ['repair', 'rework'],
    inspector:  ['inspection'],
    assembler:  ['disassembly', 'assembly'],
    supervisor: [], // vê tudo
    financial:  [],
    admin:      [],
  }
  const myStepTypes = ROLE_STEP_TYPES[ctx.activeRole] ?? []
  const myTasks = myStepTypes.length > 0
    ? queue.filter(t => myStepTypes.includes(t.step_type))
    : queue

  // Tarefa em andamento
  const currentTask = myTasks.find(t => t.status === 'in_progress')
  // Fila (queued)
  const queuedTasks = myTasks.filter(t => t.status === 'queued')

  // Tarefas aguardando outras equipes (inspection/assembly do mesmo técnico, queued)
  const waitingTasks = queue.filter(t =>
    ['inspection', 'assembly'].includes(t.step_type) &&
    t.status === 'queued'
  )

  // Home por função
  if (ctx.activeRole === 'pdr_tech') {
    return (
      <MobileHomePDR
        ctx={ctx}
        currentTask={currentTask ?? null}
        queuedTasks={queuedTasks}
        waitingTasks={waitingTasks}
      />
    )
  }

  if (ctx.activeRole === 'inspector') {
    return (
      <MobileHomeInspector
        ctx={ctx}
        currentTask={currentTask ?? null}
        queuedTasks={queuedTasks}
      />
    )
  }

  if (ctx.activeRole === 'assembler') {
    // Separar desmontagem e montagem na fila
    const disassemblyTasks = queuedTasks.filter(t => t.step_type === 'disassembly')
    const assemblyTasks    = queuedTasks.filter(t => t.step_type === 'assembly')

    // Resolver repairStepId para auto-criar tarefa de reparo ao concluir desmontagem
    let repairStepId: string | undefined
    const sampleTask = myTasks[0]
    if (sampleTask?.workflow_step_id) {
      const { data: currentStep } = await supabase
        .from('workflow_steps')
        .select('template_id')
        .eq('id', sampleTask.workflow_step_id)
        .single()

      if (currentStep?.template_id) {
        const { data: steps } = await supabase
          .from('workflow_steps')
          .select('id, step_type')
          .eq('template_id', currentStep.template_id)
          .eq('is_active', true)

        repairStepId = steps?.find(s => s.step_type === 'repair')?.id
      }
    }

    return (
      <MobileHomeAssembler
        ctx={ctx}
        currentTask={currentTask ?? null}
        disassemblyTasks={disassemblyTasks}
        assemblyTasks={assemblyTasks}
        repairStepId={repairStepId}
      />
    )
  }

  if (ctx.activeRole === 'supervisor' || ctx.activeRole === 'admin') {
    const stepCounts = await getOperationStepCounts(ctx.operationId)
    return (
      <MobileHomeSupervisor
        ctx={ctx}
        queue={queue}
        stepCounts={stepCounts}
      />
    )
  }

  // Fallback — redirecionar para fila
  redirect(`/mobile/queue?role=${ctx.activeRole}&op=${ctx.operationId}`)
}
