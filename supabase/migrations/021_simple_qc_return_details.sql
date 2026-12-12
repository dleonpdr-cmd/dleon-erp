-- Add structured context to the existing return transaction and keep the two-argument RPC available.
BEGIN;

CREATE OR REPLACE FUNCTION public.devolver_qc_simples(
  p_work_order_id uuid,
  p_reason_code text,
  p_item_ids uuid[],
  p_note text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_actor uuid := auth.uid();
  v_reviewed_at timestamptz := now();
  v_note text := nullif(regexp_replace(coalesce(p_note, ''), '^\s+|\s+$', '', 'g'), '');
  v_item_ids uuid[] := coalesce(p_item_ids, ARRAY[]::uuid[]);
  v_parts text[];
  v_reason_label text;
  v_message text;
  v_events integer;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.perfis WHERE id = v_actor AND ativo AND perfil = 'admin') THEN
    RAISE EXCEPTION 'Acesso negado: somente administradores podem devolver OS para reparo';
  END IF;

  v_reason_label := CASE p_reason_code
    WHEN 'dent_remaining' THEN 'Ainda tem amassado'
    WHEN 'finish_review' THEN 'Revisar acabamento'
    WHEN 'other' THEN 'Outro'
  END;

  IF v_reason_label IS NULL THEN
    RAISE EXCEPTION 'Selecione um motivo de devolução válido';
  END IF;
  IF p_reason_code = 'other' AND v_note IS NULL THEN
    RAISE EXCEPTION 'Descreva o motivo ao selecionar Outro';
  END IF;
  IF length(v_note) > 1000 THEN
    RAISE EXCEPTION 'A observação deve ter até 1000 caracteres';
  END IF;

  SELECT coalesce(array_agg(part_label ORDER BY sort_order, id), ARRAY[]::text[])
    INTO v_parts
  FROM public.work_order_items
  WHERE work_order_id = p_work_order_id AND id = ANY(v_item_ids);

  IF cardinality(v_parts) <> cardinality(v_item_ids) THEN
    RAISE EXCEPTION 'Selecione apenas peças desta ordem de serviço';
  END IF;

  v_message := CASE WHEN cardinality(v_parts) = 0 THEN 'Veículo inteiro'
    ELSE array_to_string(v_parts, ', ') END || ' · ' || v_reason_label
    || coalesce(E'\n' || v_note, '');

  PERFORM public.devolver_qc_simples(p_work_order_id, v_message);

  UPDATE public.work_order_events
  SET payload = payload || jsonb_build_object(
    'reason_code', p_reason_code,
    'item_ids', v_item_ids,
    'parts', v_parts,
    'note', v_note
  )
  WHERE work_order_id = p_work_order_id
    AND user_id = v_actor
    AND event_type = 'returned_to_repair'
    AND payload->>'reviewed_at' = jsonb_build_object('at', v_reviewed_at)->>'at'
    AND payload->>'motivo' = v_message;

  GET DIAGNOSTICS v_events = ROW_COUNT;
  IF v_events <> 1 THEN
    RAISE EXCEPTION 'Não foi possível registrar os detalhes da devolução';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.devolver_qc_simples(uuid, text, uuid[], text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.devolver_qc_simples(uuid, text, uuid[], text) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
