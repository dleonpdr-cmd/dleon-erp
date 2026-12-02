/**
 * Server Actions para o fluxo de revisão de orçamentos (Etapa 5).
 *
 * Todas as ações delegam às funções SECURITY DEFINER no banco:
 *   • process_estimate_review  — aprovar / devolver (escritório)
 *   • assign_estimate_responsible — admin atribui responsável legado
 *   • get_review_history       — histórico de eventos
 *
 * A autorização real (perfil, vínculo de operação, responsável) é
 * verificada dentro de cada função no banco via auth.uid(). Este
 * arquivo é somente o wrapper TypeScript/Server Action.
 */

'use server'

import { createSupabaseServerClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'

// ─── Tipos ────────────────────────────────────────────────────────────────────

export type ReviewEvent = {
  id: string
  event_type: 'submitted' | 'approved' | 'returned' | 'assigned'
  actor_id: string | null
  note: string | null
  created_at: string
}

// ─── Aprovar orçamento ────────────────────────────────────────────────────────

export async function approveEstimate(
  documentId: string,
  expectedVersion: number,
): Promise<{ error?: string }> {
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc('process_estimate_review', {
    p_document_id:      documentId,
    p_action:           'approved',
    p_expected_version: expectedVersion,
    p_note:             null,
  })
  if (error) return { error: error.message }

  revalidatePath(`/estimativas/${documentId}`)
  revalidatePath('/estimativas')
  return {}
}

// ─── Devolver orçamento ───────────────────────────────────────────────────────

export async function returnEstimate(
  documentId: string,
  expectedVersion: number,
  note: string,
): Promise<{ error?: string }> {
  // Validação antecipada no TypeScript (o banco também valida)
  if (!note || note.trim() === '') {
    return { error: 'Motivo obrigatório para devolução' }
  }
  if (note.trim().length > 500) {
    return { error: `Motivo não pode exceder 500 caracteres (atual: ${note.trim().length})` }
  }

  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc('process_estimate_review', {
    p_document_id:      documentId,
    p_action:           'returned',
    p_expected_version: expectedVersion,
    p_note:             note.trim(),
  })
  if (error) return { error: error.message }

  revalidatePath(`/estimativas/${documentId}`)
  revalidatePath('/estimativas')
  return {}
}

// ─── Atribuir responsável legado (admin) ──────────────────────────────────────

export async function assignEstimateResponsible(
  documentId: string,
  technicianUserId: string,
): Promise<{ error?: string }> {
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc('assign_estimate_responsible', {
    p_document_id:        documentId,
    p_technician_user_id: technicianUserId,
  })
  if (error) return { error: error.message }

  revalidatePath(`/estimativas/${documentId}`)
  return {}
}

// ─── Iniciar precificação (admin) ─────────────────────────────────────────────

/**
 * submitted (pricing_delegated=true) → pricing_pending
 * Somente administrador ativo pode chamar (validação no banco).
 */
export async function startPricing(
  documentId: string,
): Promise<{ error?: string }> {
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc('start_pricing', {
    p_document_id: documentId,
  })
  if (error) return { error: error.message }

  revalidatePath(`/estimativas/${documentId}`)
  revalidatePath('/estimativas')
  return {}
}

// ─── Definir preço de item (admin) ────────────────────────────────────────────

/**
 * Define unit_price de um item durante a fase pricing_pending.
 * subtotal = price × 1 (NÃO multiplicado por dent_count).
 * Registra price_modified_by / price_modified_at no banco.
 */
export async function setItemPrice(
  documentId: string,
  partId: string,
  price: number,
): Promise<{ error?: string }> {
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc('set_item_price', {
    p_document_id: documentId,
    p_part_id:     partId,
    p_price:       price,
  })
  if (error) return { error: error.message }

  revalidatePath(`/estimativas/${documentId}`)
  return {}
}

// ─── Confirmar orçamento (admin) ───────────────────────────────────────────────

/**
 * pricing_pending → approved.
 * Falha se qualquer item com damage_level ainda tiver unit_price NULL.
 * Calcula total_amount e grava pricing_confirmed no histórico.
 */
export async function confirmEstimatePricing(
  documentId: string,
  expectedVersion: number,
): Promise<{ error?: string }> {
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc('confirm_estimate_pricing', {
    p_document_id:      documentId,
    p_expected_version: expectedVersion,
  })
  if (error) return { error: error.message }

  revalidatePath(`/estimativas/${documentId}`)
  revalidatePath('/estimativas')
  return {}
}

// ─── Histórico de revisão ─────────────────────────────────────────────────────

export async function getReviewHistory(
  documentId: string,
): Promise<{ data?: ReviewEvent[]; error?: string }> {
  const supabase = await createSupabaseServerClient()
  const { data, error } = await supabase.rpc('get_review_history', {
    p_document_id: documentId,
  })
  if (error) return { error: error.message }
  return { data: (data ?? []) as ReviewEvent[] }
}
