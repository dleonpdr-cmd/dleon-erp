/**
 * Autorização para acesso a orçamentos individuais mobile.
 *
 * Regras cumulativas (todas devem ser satisfeitas):
 *   1. Usuário autenticado (auth.getUser)
 *   2. Documento existe e é do tipo 'estimate'
 *   3. Orçamento vinculado a uma operação
 *      (documents.operation_id ?? cases.operation_id)
 *   4. Usuário tem registro em 'technicians' (user_id = auth.uid)
 *   5. Técnico é membro ativo da operação (operation_members.left_at IS NULL)
 *   6. Técnico tem permissão 'can_create_individual_estimate'
 *
 * Reutilizado em:
 *   • app/mobile/estimativa/[id]/page.tsx
 *   • app/mobile/estimativa/[id]/revisao/page.tsx
 *   • app/api/estimativas/actions.ts → saveVehicleMapPanel
 *   • app/api/estimativas/actions.ts → finalizarEstimativaMobile
 */

import { createSupabaseServerClient } from '@/lib/supabase/server'

export type EstimativaAuthOk = {
  authorized: true
  technicianId: string
  operationId: string
}

export type EstimativaAuthError = {
  authorized: false
  reason: string
}

export type EstimativaAuthResult = EstimativaAuthOk | EstimativaAuthError

/** Técnico logado é membro ativo da operação e tem 'can_create_individual_estimate'. */
export async function canCreateEstimateInOperation(operationId: string): Promise<boolean> {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return false
  const { data: tech } = await supabase.from('technicians').select('id').eq('user_id', user.id).single()
  if (!tech) return false
  const { data: member } = await supabase
    .from('operation_members').select('id')
    .eq('technician_id', tech.id).eq('operation_id', operationId).is('left_at', null).maybeSingle()
  if (!member) return false
  const { data: perm } = await supabase
    .from('technician_permissions').select('permission')
    .eq('technician_id', tech.id).eq('permission', 'can_create_individual_estimate').maybeSingle()
  return !!perm
}

export async function checkEstimativaAccess(
  documentId: string,
): Promise<EstimativaAuthResult> {
  const supabase = await createSupabaseServerClient()

  // 1. Autenticação
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { authorized: false, reason: 'Não autenticado' }

  // 2. Documento existe e é uma estimativa; inclui fallback de operação via case
  const { data: doc } = await supabase
    .from('documents')
    .select('id, doc_type, operation_id, case_id, cases(operation_id)')
    .eq('id', documentId)
    .eq('doc_type', 'estimate')
    .single()

  if (!doc) return { authorized: false, reason: 'Orçamento não encontrado' }

  // 3. Resolver operation_id (documents primeiro, depois cases)
  const rawCases = doc.cases as unknown
  const caseOpId: string | null = Array.isArray(rawCases)
    ? ((rawCases[0] as { operation_id: string | null } | undefined)?.operation_id ?? null)
    : ((rawCases as { operation_id: string | null } | null)?.operation_id ?? null)
  const operationId: string | null = (doc as any).operation_id ?? caseOpId ?? null

  if (!operationId) {
    return {
      authorized: false,
      reason: 'Orçamento não vinculado a uma operação. Contate o administrador.',
    }
  }

  // 4. Técnico vinculado ao usuário
  const { data: tech } = await supabase
    .from('technicians')
    .select('id')
    .eq('user_id', user.id)
    .single()

  if (!tech) return { authorized: false, reason: 'Usuário não cadastrado como técnico' }

  // 5. Técnico é membro ativo da operação
  const { data: member } = await supabase
    .from('operation_members')
    .select('id')
    .eq('technician_id', tech.id)
    .eq('operation_id', operationId)
    .is('left_at', null)
    .single()

  if (!member) {
    return {
      authorized: false,
      reason: 'Você não é membro ativo da operação deste orçamento',
    }
  }

  // 6. Técnico tem permissão can_create_individual_estimate
  const { data: perm } = await supabase
    .from('technician_permissions')
    .select('permission')
    .eq('technician_id', tech.id)
    .eq('permission', 'can_create_individual_estimate')
    .single()

  if (!perm) {
    return {
      authorized: false,
      reason: 'Você não tem permissão para acessar orçamentos individuais',
    }
  }

  return { authorized: true, technicianId: tech.id, operationId }
}
