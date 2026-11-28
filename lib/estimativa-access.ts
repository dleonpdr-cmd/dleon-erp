/**
 * Autorização de escritório para a área de orçamentos (/estimativas).
 *
 * Regras:
 *   • admin     → acesso total (opIds = null significa sem filtro)
 *   • supervisor → apenas operações com vínculo ativo em operation_members
 *                  (via technicians.user_id); se opIds = [] não há vínculo
 *   • outros    → sem acesso (opIds = 'denied')
 *
 * Fallback de operação nos documentos:
 *   documents.operation_id ?? cases.operation_id
 *   Se ambos forem null → somente admin pode ver.
 */

import { createServerClient } from '@supabase/ssr'

export type OfficeAccessResult =
  | { role: 'admin';     opIds: null }
  | { role: 'supervisor'; opIds: string[] }
  | { role: 'denied' }

export async function getOfficeAccess(userId: string): Promise<OfficeAccessResult> {
  const sb = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { cookies: { getAll: () => [], setAll: () => {} } }
  )

  const { data: p } = await sb
    .from('perfis')
    .select('perfil, ativo')
    .eq('id', userId)
    .single()

  if (!p || !p.ativo) return { role: 'denied' }

  if (p.perfil === 'admin') return { role: 'admin', opIds: null }

  if (p.perfil === 'supervisor') {
    // Resolver technician_id do usuário
    const { data: tech } = await sb
      .from('technicians')
      .select('id')
      .eq('user_id', userId)
      .single()

    if (!tech) return { role: 'supervisor', opIds: [] }

    // Operações ativas deste técnico
    const { data: memberships } = await sb
      .from('operation_members')
      .select('operation_id')
      .eq('technician_id', tech.id)
      .is('left_at', null)

    const opIds = (memberships ?? []).map((m: any) => m.operation_id as string)
    return { role: 'supervisor', opIds }
  }

  return { role: 'denied' }
}

/**
 * Verifica se um documento é visível para o acesso dado.
 * docOpId: documents.operation_id
 * caseOpId: cases.operation_id (fallback)
 */
export function docIsVisible(
  access: OfficeAccessResult,
  docOpId: string | null,
  caseOpId: string | null,
): boolean {
  if (access.role === 'denied') return false
  if (access.role === 'admin') return true

  const operationId = docOpId ?? caseOpId ?? null
  if (operationId === null) return false // sem operação → só admin
  return access.opIds.includes(operationId)
}
