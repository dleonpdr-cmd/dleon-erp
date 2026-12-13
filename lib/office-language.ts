import { mobileCopy } from '@/lib/mobile-language'
import { localeTag, type AppLanguage } from '@/lib/app-language'

/**
 * Textos fixos do escritório (menus, botões, status, mensagens) em pt / ja / en.
 * Ordem de cada entrada: [português, japonês, inglês].
 * Nada aqui toca em conteúdo digitado pelas pessoas (nomes, placas, observações, motivos).
 */
const labels = {
  // ── Menu e barra superior ──
  language:       ['Idioma do app', 'アプリの言語', 'App language'],
  languageError:  ['Não foi possível salvar o idioma. Tente novamente.', '言語を保存できませんでした。もう一度お試しください。', 'Could not save your language. Try again.'],
  navDashboard:   ['Dashboard', 'ダッシュボード', 'Dashboard'],
  navOperations:  ['Operações', '案件グループ', 'Operations'],
  navWorkflows:   ['Workflows', 'ワークフロー', 'Workflows'],
  navCases:       ['Casos', '案件', 'Cases'],
  navWorkOrders:  ['Ordens de Serviço', '作業指示', 'Work orders'],
  navEstimates:   ['Orçamentos', '見積書', 'Estimates'],
  navCustomers:   ['Clientes', '顧客', 'Customers'],
  navVehicles:    ['Veículos', '車両', 'Vehicles'],
  navTechnicians: ['Técnicos', '技術者', 'Technicians'],
  navPrices:      ['Tabela de Preços', '価格表', 'Price list'],
  navCommissions: ['Comissões', '歩合', 'Commissions'],
  navPayments:    ['Pagamentos', '支払い', 'Payments'],
  navUsers:       ['Usuários', 'ユーザー', 'Users'],

  // ── Lista de Ordens de Serviço ──
  woCount:        ['{n} OS registradas', '作業指示 {n}件', '{n} work orders'],
  woAllOrders:    ['TODAS AS ORDENS', 'すべての作業指示', 'ALL WORK ORDERS'],
  woEmpty:        ['Nenhuma OS criada ainda. Crie uma OS a partir de um caso com orçamento aprovado.', '作業指示はまだありません。承認済みの見積がある案件から作成してください。', 'No work orders yet. Create one from a case with an approved estimate.'],
  colWo:          ['OS', '作業指示', 'WO'],
  colCustomer:    ['Cliente', '顧客', 'Customer'],
  colVehiclePlate:['Veículo / Placa', '車両 / ナンバー', 'Vehicle / Plate'],
  colPanels:      ['Painéis', 'パネル', 'Panels'],
  colLead:        ['Responsável', '担当', 'Lead'],
  colStatus:      ['Status', 'ステータス', 'Status'],
  colTime:        ['Tempo', '時間', 'Time'],
  open:           ['Abrir →', '開く →', 'Open →'],

  // ── Detalhe da OS: cabeçalho ──
  caseLabel:      ['Caso {n}', '案件 {n}', 'Case {n}'],
  backToCase:     ['← Caso', '← 案件', '← Case'],

  // ── Próxima ação ──
  nextActionTitle:['PRÓXIMA AÇÃO', '次のアクション', 'NEXT ACTION'],
  nextStart:      ['Iniciar reparo', '修理を開始', 'Start repair'],
  nextResume:     ['Retomar reparo', '修理を再開', 'Resume repair'],
  nextPanels:     ['Concluir {n} painel(is) restante(s)', '残り {n} パネルを完了', 'Complete {n} remaining panel(s)'],
  nextFinish:     ['Finalizar reparo', '修理を完了', 'Finish repair'],
  nextSimpleQc:   ['Conferir ou devolver ao técnico', '検査するか、技術者に差し戻す', 'Approve or return to the technician'],
  nextDetailedQc: ['Aguardando revisão de QC', 'QCレビュー待ち', 'Awaiting QC review'],
  nextFixPanels:  ['Corrigir {n} painel(is)', '{n} パネルを修正', 'Fix {n} panel(s)'],
  nextReturn:     ['Retornar para reparo', '修理に戻す', 'Return to repair'],
  nextReady:      ['Marcar como pronto para faturar', '請求準備完了にする', 'Mark as ready to invoice'],
  nextInvoice:    ['Ir para faturamento', '請求へ移動', 'Go to billing'],
  modeSimple:     ['Modo Simples', 'シンプルモード', 'Simple mode'],
  modeDetailed:   ['Modo Detalhado', '詳細モード', 'Detailed mode'],

  // ── KPIs ──
  kpiStatus:      ['Status', 'ステータス', 'Status'],
  kpiLead:        ['Responsável', '担当', 'Lead'],
  kpiStart:       ['Início', '開始', 'Start'],
  kpiWorked:      ['Tempo efetivo', '実作業時間', 'Worked time'],
  kpiConference:  ['Conferência', '検査', 'Inspection'],
  confWaived:     ['Dispensada', '免除', 'Waived'],
  confApproved:   ['✓ Aprovado', '✓ 承認', '✓ Approved'],
  confRejected:   ['✗ Reprovado', '✗ 差し戻し', '✗ Rejected'],
  confInReview:   ['Em revisão', '確認中', 'In review'],
  confPending:    ['Pendente', '未実施', 'Pending'],

  // ── Botões ──
  btnStart:       ['▶ Iniciar reparo', '▶ 修理を開始', '▶ Start repair'],
  btnPause:       ['⏸ Pausar', '⏸ 一時停止', '⏸ Pause'],
  btnFinish:      ['✓ Finalizar reparo', '✓ 修理を完了', '✓ Finish repair'],
  btnResume:      ['▶ Retomar reparo', '▶ 修理を再開', '▶ Resume repair'],
  btnApprove:     ['✓ Conferido', '✓ 検査済み', '✓ Approved'],
  btnReturn:      ['↩ Devolver', '↩ 差し戻す', '↩ Return'],
  btnStartQc:     ['🔍 Iniciar QC', '🔍 QCを開始', '🔍 Start QC'],
  btnReturnRepair:['↩ Retornar para reparo', '↩ 修理に戻す', '↩ Return to repair'],
  btnReady:       ['$ Marcar pronto para faturar', '$ 請求準備完了にする', '$ Mark ready to invoice'],
  btnCreateInvoice:['Ir para faturamento →', '請求へ移動 →', 'Go to billing →'],
  invoiceFromWo:  ['OS de origem', '元の作業指示', 'Source work order'],

  // ── Criar OS pelo caso ──
  osCreateBtn:    ['+ Criar OS', '+ 作業指示を作成', '+ Create work order'],
  osCreateTitle:  ['Criar Ordem de Serviço', '作業指示を作成', 'Create work order'],
  osCreate:       ['Criar OS', '作業指示を作成', 'Create work order'],
  osCreating:     ['Criando...', '作成中...', 'Creating...'],
  osVehicle:      ['Veículo', '車両', 'Vehicle'],
  osTechnician:   ['Técnico responsável', '担当技術者', 'Responsible technician'],
  osNoTechnician: ['— sem responsável —', '— 担当なし —', '— no technician —'],
  osTechFromCase: ['Técnico do caso', '案件の担当技術者', 'Case technician'],
  osEstimate:     ['Orçamento', '見積書', 'Estimate'],
  osNoEstimate:   ['— sem orçamento —', '— 見積書なし —', '— no estimate —'],
  osEstIssued:    ['emitido', '発行済み', 'issued'],
  osEstDraft:     ['rascunho', '下書き', 'draft'],
  osPartsTitle:   ['Peças desta OS', 'この作業指示の部位', 'Parts in this work order'],
  osPartsFromEst: ['Peças trazidas do orçamento. Desmarque o que não será reparado agora; o orçamento não muda.', '見積書から取り込んだ部位です。今回修理しないものは外してください（見積書は変更されません）。', 'Parts brought from the estimate. Uncheck what will not be repaired now; the estimate stays unchanged.'],
  osPartsFromCase:['Peças já marcadas no caso. Ajuste a quantidade, remova ou adicione do catálogo.', '案件に登録済みの部位です。数量の調整、削除、カタログからの追加ができます。', 'Parts already marked on the case. Adjust, remove or add from the catalog.'],
  osDents:        ['amassados', '凹み', 'dents'],
  osPriceTbd:     ['A definir', '未定', 'To be defined'],
  osPricePh:      ['Preço (opcional)', '金額（任意）', 'Price (optional)'],
  osAddPart:      ['+ Adicionar peça do catálogo', '+ カタログから部位を追加', '+ Add part from catalog'],
  osNoParts:      ['Nenhuma peça selecionada.', '部位が選択されていません。', 'No parts selected.'],
  osNotes:        ['Observações (opcional)', '備考（任意）', 'Notes (optional)'],
  osNotesPh:      ['Instruções para o técnico...', '技術者への指示...', 'Instructions for the technician...'],
  osNeedPart:     ['Selecione ao menos uma peça.', '部位を1つ以上選択してください。', 'Select at least one part.'],
  osRemovePart:   ['Remover', '削除', 'Remove'],
  btnAddTech:     ['+ Técnico', '+ 技術者', '+ Technician'],
  cancel:         ['Cancelar', 'キャンセル', 'Cancel'],
  add:            ['Adicionar', '追加', 'Add'],

  // ── Painéis, equipe, timeline ──
  panelsTitle:    ['PAINÉIS — {done}/{total} concluídos', 'パネル — {done}/{total} 完了', 'PANELS — {done}/{total} completed'],
  panelsEmpty:    ['Nenhum painel vinculado a esta OS.', 'この作業指示にパネルは紐づいていません。', 'No panels linked to this work order.'],
  dents:          ['{n} dentes', '凹み {n}箇所', '{n} dents'],
  itemStart:      ['Iniciar', '開始', 'Start'],
  teamTitle:      ['EQUIPE', 'チーム', 'TEAM'],
  teamEmpty:      ['Nenhum técnico atribuído.', '技術者が割り当てられていません。', 'No technician assigned.'],
  roleLead:       ['Responsável', '責任者', 'Lead'],
  roleAssistant:  ['Auxiliar', '補助', 'Assistant'],
  timelineTitle:  ['TIMELINE', 'タイムライン', 'TIMELINE'],
  timelineEmpty:  ['Nenhum evento registrado.', '記録されたイベントはありません。', 'No events recorded.'],
  invoiceIssued:  ['Fatura emitida', '請求書発行', 'Invoice issued'],

  // ── QC detalhado ──
  qcTitle:        ['Checklist de QC', 'QCチェックリスト', 'QC checklist'],
  qcNotes:        ['Observação geral', '全体メモ', 'General notes'],
  qcRejReason:    ['Motivo da reprovação (se houver)', '差し戻し理由（ある場合）', 'Rejection reason (if any)'],
  qcRejPlaceholder:['Ex: O teto ainda apresenta ondulação...','例: ルーフにまだうねりがあります…', 'E.g. Roof still shows waviness…'],
  qcReject:       ['✗ Reprovar QC', '✗ QCを差し戻す', '✗ Reject QC'],
  qcApprove:      ['✓ Aprovar QC', '✓ QCを承認', '✓ Approve QC'],

  // ── Modais ──
  returnTitle:    ['Devolver para reparo', '修理に差し戻す', 'Return to repair'],
  returnHelp:     ['O técnico receberá a OS de volta com seu motivo.', '技術者に理由とともに作業指示が戻ります。', 'The technician will get the work order back with your reason.'],
  returnReason:   ['Motivo da devolução *', '差し戻し理由 *', 'Reason for returning *'],
  returnChooseReason: ['Selecione um motivo', '理由を選択', 'Select a reason'],
  returnParts: ['Peças a corrigir', '手直し箇所', 'Parts to fix'],
  returnWholeVehicle: ['Veículo inteiro', '車両全体', 'Whole vehicle'],
  returnNoteOptional: ['Observação (opcional)', '補足（任意）', 'Note (optional)'],
  returnNoteRequired: ['Explique o motivo *', '理由の詳細（必須）', 'Describe the reason *'],
  returnPlaceholder:['Descreva o que precisa ser corrigido...', '修正が必要な内容を書いてください…', 'Describe what needs to be fixed…'],
  returnConfirm:  ['↩ Confirmar devolução', '↩ 差し戻しを確定', '↩ Confirm return'],
  pauseTitle:     ['Pausar serviço', '作業を一時停止', 'Pause work'],
  pauseReasonLabel:['Motivo', '理由', 'Reason'],
  notesOptional:  ['Observação (opcional)', 'メモ（任意）', 'Notes (optional)'],
  pauseConfirm:   ['Confirmar pausa', '一時停止を確定', 'Confirm pause'],
  addTechTitle:   ['Adicionar técnico', '技術者を追加', 'Add technician'],
  selectPlaceholder:['— selecionar —', '— 選択 —', '— select —'],

  // ── Mensagens de retorno ──
  errorPrefix:    ['Erro: ', 'エラー: ', 'Error: '],
  flashStarted:   ['Reparo iniciado!', '修理を開始しました', 'Repair started!'],
  flashPaused:    ['Serviço pausado.', '作業を一時停止しました。', 'Work paused.'],
  flashResumed:   ['Reparo retomado!', '修理を再開しました', 'Repair resumed!'],
  flashDone:      ['OS concluída!', '作業指示が完了しました', 'Work order completed!'],
  flashWaitingQc: ['Aguardando conferência.', '検査待ちです。', 'Awaiting inspection.'],
  flashApproved:  ['Conferência aprovada!', '検査を承認しました', 'Inspection approved!'],
  flashNeedReason:['Informe o motivo da devolução.', '差し戻し理由を入力してください。', 'Enter the reason for returning.'],
  flashReturned:  ['OS devolvida para o técnico.', '技術者に差し戻しました。', 'Work order returned to the technician.'],
  flashBackToRepair:['Retornou para reparo.', '修理に戻しました。', 'Returned to repair.'],
  flashReady:     ['Pronto para faturar!', '請求準備完了にしました', 'Ready to invoice!'],
  flashQcApproved:['QC aprovado! OS concluída.', 'QCを承認しました。作業指示は完了です。', 'QC approved! Work order completed.'],
  flashQcRejected:['QC reprovado.', 'QCを差し戻しました。', 'QC rejected.'],
  flashTechAdded: ['{name} adicionado.', '{name} を追加しました。', '{name} added.'],

  // Pagamentos
  paymentsTitle: ['Pagamentos dos clientes', '顧客からの入金', 'Customer payments'],
  paymentsSubtitle: ['Recebimentos por caso', '案件ごとの入金状況', 'Receipts by case'],
  paymentBilled: ['Total faturado', '請求総額', 'Total invoiced'],
  paymentReceived: ['Total recebido', '入金総額', 'Total received'],
  paymentBalance: ['Saldo pendente', '未収残高', 'Outstanding balance'],
  paymentPaid: ['Pago', '入金済み', 'Paid'],
  paymentPartial: ['Parcial', '一部入金', 'Partially paid'],
  paymentPending: ['Aguardando', '入金待ち', 'Awaiting payment'],
  paymentOverdue: ['Atrasado', '支払期限超過', 'Overdue'],
  paymentColumnCase: ['Caso', '案件', 'Case'],
  paymentColumnAmount: ['Valor', '金額', 'Amount'],
  paymentColumnReceived: ['Recebido', '入金額', 'Received'],
  paymentColumnBalance: ['Saldo', '残高', 'Balance'],
  paymentEmpty: ['Nenhum caso encontrado.', '案件が見つかりません。', 'No cases found.'],
  invoiceQueueTitle: ['Fila de faturamento — OS', '請求待ちの作業指示', 'Work order billing queue'],
  invoiceQueueSubtitle: ['Ordens de serviço prontas para faturar', '請求準備が完了した作業指示', 'Work orders ready to invoice'],
  invoiceQueueEmpty: ['Nenhuma OS aguardando faturamento.', '請求待ちの作業指示はありません。', 'No work orders awaiting billing.'],
  invoiceQueueError: ['Não foi possível carregar a fila de faturamento.', '請求待ち一覧を読み込めませんでした。', 'Could not load the billing queue.'],
  invoiceCustomerVehicle: ['Cliente / veículo', '顧客・車両', 'Customer / vehicle'],
  invoiceReleased: ['Liberado', '請求準備日', 'Released'],
  invoiceOne: ['Faturar {n} OS', '{n}件の請求書を作成', 'Invoice {n} work order'],
  invoiceMany: ['Faturar {n} OSs', '{n}件の請求書を作成', 'Invoice {n} work orders'],
  invoiceSelectedOne: ['{n} OS selecionada', '{n}件を選択中', '{n} work order selected'],
  invoiceSelectedMany: ['{n} OSs selecionadas', '{n}件を選択中', '{n} work orders selected'],
  invoiceCreate: ['Criar fatura', '請求書を作成', 'Create invoice'],
  invoiceTotal: ['Valor total (¥)', '合計金額（円）', 'Total amount (¥)'],
  invoiceDueDate: ['Data de vencimento', '支払期限', 'Due date'],
  invoiceNotes: ['Observações (opcional)', '備考（任意）', 'Notes (optional)'],
  invoiceIssue: ['Emitir fatura', '請求書を発行', 'Issue invoice'],
  invoiceProcessing: ['Processando…', '処理中…', 'Processing…'],
  invoiceNoSelection: ['Selecione ao menos uma OS.', '作業指示を1件以上選択してください。', 'Select at least one work order.'],
  invoiceMixedCustomers: ['As OS pertencem a clientes diferentes. Fature separadamente.', '異なる顧客の作業指示は、顧客ごとに請求してください。', 'These work orders belong to different customers. Invoice them separately.'],
  invoiceInvalidAmount: ['Informe um valor maior que zero.', '0円より大きい金額を入力してください。', 'Enter an amount greater than zero.'],
  invoiceMissingDueDate: ['Informe a data de vencimento.', '支払期限を入力してください。', 'Enter a due date.'],
  invoiceSuccess: ['Fatura criada com sucesso!', '請求書を作成しました。', 'Invoice created successfully!'],
} satisfies Record<string, [string, string, string]>

export type OfficeKey = keyof typeof labels

const itemStatuses: Record<string, [string, string, string]> = {
  pending:     ['Pendente', '未着手', 'Pending'],
  in_progress: ['Em andamento', '作業中', 'In progress'],
  completed:   ['Concluído', '完了', 'Completed'],
  issue:       ['Problema', '問題あり', 'Issue'],
}

const pauseReasons: Record<string, [string, string, string]> = {
  lunch:               ['Almoço', '昼休み', 'Lunch'],
  waiting_part:        ['Aguardando peça', '部品待ち', 'Waiting for part'],
  vehicle_unavailable: ['Veículo indisponível', '車両が使えない', 'Vehicle unavailable'],
  client:              ['Aguardando cliente', '顧客待ち', 'Waiting for customer'],
  other:               ['Outro', 'その他', 'Other'],
}

const qcChecks: Record<string, [string, string, string]> = {
  visual_finish:     ['Acabamento visual', '外観の仕上がり', 'Visual finish'],
  reflection:        ['Reflexo da peça', '映り込み', 'Panel reflection'],
  waviness:          ['Ondulação', 'うねり', 'Waviness'],
  tool_marks:        ['Marcas de ferramenta', '工具跡', 'Tool marks'],
  alignment:         ['Alinhamento', 'チリ合わせ', 'Alignment'],
  disassembly:       ['Desmontagem / remontagem', '脱着', 'Disassembly / reassembly'],
  cleaning:          ['Limpeza', '清掃', 'Cleaning'],
  final_photos:      ['Fotos finais', '完成写真', 'Final photos'],
  additional_damage: ['Dano adicional', '追加の損傷', 'Additional damage'],
  final_note:        ['Observação final', '最終メモ', 'Final note'],
}

const events: Record<string, [string, string, string]> = {
  created:            ['OS criada', '作業指示を作成', 'Work order created'],
  started:            ['Reparo iniciado', '修理開始', 'Repair started'],
  paused:             ['Serviço pausado', '作業を一時停止', 'Work paused'],
  resumed:            ['Serviço retomado', '作業を再開', 'Work resumed'],
  item_started:       ['Painel iniciado', 'パネル開始', 'Panel started'],
  item_completed:     ['Painel concluído', 'パネル完了', 'Panel completed'],
  item_issue:         ['Problema no painel', 'パネルに問題', 'Panel issue'],
  qc_submitted:       ['QC submetido', 'QCを提出', 'QC submitted'],
  qc_approved:        ['QC aprovado', 'QC承認', 'QC approved'],
  qc_rejected:        ['QC reprovado', 'QC差し戻し', 'QC rejected'],
  returned_to_repair: ['Retornou para reparo', '修理に戻った', 'Returned to repair'],
  ready_to_invoice:   ['Pronto para faturar', '請求準備完了', 'Ready to invoice'],
  technician_added:   ['Técnico adicionado', '技術者を追加', 'Technician added'],
  technician_removed: ['Técnico removido', '技術者を削除', 'Technician removed'],
  note_added:         ['Observação registrada', 'メモを記録', 'Note added'],
  status_changed:     ['Status alterado', 'ステータス変更', 'Status changed'],
  cancelled:          ['OS cancelada', '作業指示をキャンセル', 'Work order cancelled'],
}

/**
 * Mensagens de erro das actions (texto em português vem do servidor).
 * Casa pelo texto exato ou pelo começo da mensagem; o que não estiver aqui aparece como veio.
 */
const errors: Array<[string, [string, string, string]]> = [
  ['Não autenticado', ['Não autenticado', 'ログインしていません', 'Not signed in']],
  ['Selecione ao menos uma peça', ['Selecione ao menos uma peça', '部位を1つ以上選択してください', 'Select at least one part']],
  ['Peça inválida ou repetida', ['Peça inválida ou repetida', '無効または重複した部位です', 'Invalid or repeated part']],
  ['Informe a quantidade de amassados', ['Informe a quantidade de amassados (1 a 999)', '凹み数を入力してください（1〜999）', 'Enter the number of dents (1 to 999)']],
  ['Preço inválido', ['Preço inválido', '金額が正しくありません', 'Invalid price']],
  ['Orçamento não pertence a este caso', ['Orçamento não pertence a este caso', 'この見積書はこの案件のものではありません', 'The estimate does not belong to this case']],
  ['Já existe uma OS para este caso', ['Já existe uma OS para este caso', 'この案件にはすでに作業指示があります', 'A work order already exists for this case']],
  ['OS não encontrada', ['OS não encontrada', '作業指示が見つかりません', 'Work order not found']],
  ['Só é possível pausar OS em andamento', ['Só é possível pausar OS em andamento', '作業中の作業指示のみ一時停止できます', 'Only work orders in progress can be paused']],
  ['Somente OS em andamento pode ser finalizada', ['Somente OS em andamento pode ser finalizada', '作業中の作業指示のみ完了できます', 'Only work orders in progress can be finished']],
  ['Acesso negado: somente administradores podem conferir OS', ['Acesso negado: somente administradores podem conferir OS', 'アクセス拒否: 検査は管理者のみ可能です', 'Access denied: only administrators can approve work orders']],
  ['Acesso negado: somente administradores podem devolver OS para reparo', ['Acesso negado: somente administradores podem devolver OS para reparo', 'アクセス拒否: 修理への差し戻しは管理者のみ可能です', 'Access denied: only administrators can return work orders to repair']],
  ['Motivo da devolução é obrigatório', ['Motivo da devolução é obrigatório', '差し戻し理由は必須です', 'A reason for returning is required']],
  ['Selecione um motivo de devolução válido', ['Selecione um motivo de devolução válido.', '差し戻し理由を選択してください。', 'Select a valid return reason.']],
  ['Descreva o motivo ao selecionar Outro', ['Descreva o motivo ao selecionar Outro.', '「その他」を選んだ場合は理由を入力してください。', 'Enter a reason when selecting Other.']],
  ['A observação deve ter até 1000 caracteres', ['A observação deve ter até 1000 caracteres.', '補足は1000文字以内で入力してください。', 'The note must be 1,000 characters or fewer.']],
  ['Selecione apenas peças desta ordem de serviço', ['Selecione apenas peças desta ordem de serviço.', 'この作業指示に含まれる部品のみ選択してください。', 'Select only parts from this work order.']],
  ['Não foi possível registrar os detalhes da devolução', ['Não foi possível registrar os detalhes da devolução.', '差し戻しの詳細を記録できませんでした。', 'Could not save the return details.']],
  ['QC só pode ser submetido em OS aguardando QC', ['QC só pode ser submetido em OS aguardando QC', 'QCは検査待ちの作業指示にのみ提出できます', 'QC can only be submitted for work orders awaiting QC']],
  ['Motivo da reprovação é obrigatório', ['Motivo da reprovação é obrigatório', '差し戻し理由は必須です', 'A rejection reason is required']],
  ['Somente OS reprovada no QC pode retornar para reparo', ['Somente OS reprovada no QC pode retornar para reparo', 'QCで差し戻された作業指示のみ修理に戻せます', 'Only work orders returned by QC can go back to repair']],
  ['Somente OS concluída pode ser marcada para faturar', ['Somente OS concluída pode ser marcada para faturar', '完了した作業指示のみ請求準備にできます', 'Only completed work orders can be marked ready to invoice']],
  ['Conferência não aprovada. Não é possível faturar sem conferência.', ['Conferência não aprovada. Não é possível faturar sem conferência.', '検査が承認されていないため、請求できません。', 'Inspection not approved. Cannot invoice without inspection.']],
  ['OS não está aguardando conferência', ['OS não está aguardando conferência', '作業指示は検査待ちではありません', 'Work order is not awaiting inspection']],
  ['Conferência simples disponível apenas', ['Conferência simples disponível apenas em OS no modo simples. Use o QC completo.', '簡易検査はシンプルモードの作業指示のみです。通常のQCを使ってください。', 'Simple inspection is only for simple-mode work orders. Use the full QC.']],
  ['Devolução simples disponível apenas', ['Devolução simples disponível apenas em OS no modo simples.', '簡易差し戻しはシンプルモードの作業指示のみです。', 'Simple return is only for simple-mode work orders.']],
  ['Acesso negado: somente financeiro ou admin podem faturar', ['Apenas o financeiro ou um administrador pode emitir faturas.', '請求書を発行できるのは経理担当者または管理者のみです。', 'Only finance staff or administrators can issue invoices.']],
  ['Nenhuma OS selecionada', ['Selecione ao menos uma OS.', '作業指示を1件以上選択してください。', 'Select at least one work order.']],
  ['Lista de OS vazia', ['Selecione ao menos uma OS.', '作業指示を1件以上選択してください。', 'Select at least one work order.']],
  ['Valor da fatura deve ser maior que zero', ['O valor da fatura deve ser maior que zero.', '請求金額は0円より大きくしてください。', 'The invoice amount must be greater than zero.']],
  ['Valor deve ser maior que zero', ['O valor da fatura deve ser maior que zero.', '請求金額は0円より大きくしてください。', 'The invoice amount must be greater than zero.']],
  ['Cliente não encontrado', ['Cliente não encontrado.', '顧客が見つかりません。', 'Customer not found.']],
  ['Lista contém', ['A seleção contém ordens de serviço duplicadas.', '選択した作業指示に重複があります。', 'The selection contains duplicate work orders.']],
  ['OS inelegíveis:', ['Algumas ordens não estão disponíveis para faturamento. Atualize a fila e selecione novamente.', '請求できない作業指示があります。一覧を更新して、もう一度選択してください。', 'Some work orders cannot be invoiced. Refresh the queue and select again.']],
  ['OS pertencem a clientes distintos', ['As OS pertencem a clientes diferentes. Fature separadamente.', '異なる顧客の作業指示は、顧客ごとに請求してください。', 'These work orders belong to different customers. Invoice them separately.']],
  ['Cliente informado não corresponde ao cliente das OS', ['O cliente informado não corresponde ao da ordem de serviço.', '指定した顧客が作業指示の顧客と一致しません。', 'The selected customer does not match the work orders.']],

]

const index = { pt: 0, ja: 1, en: 2 } as const

export function officeCopy(language: AppLanguage) {
  const pos = index[language]
  const tag = localeTag[language]
  const shared = mobileCopy(language)
  const lookup = (table: Record<string, [string, string, string]>, key: string) =>
    Object.hasOwn(table, key) ? table[key][pos] : key

  return {
    language,
    t: (key: OfficeKey, vars?: Record<string, string | number>) => {
      let text: string = labels[key][pos]
      if (vars) for (const [k, v] of Object.entries(vars)) text = text.replaceAll(`{${k}}`, String(v))
      return text
    },
    /** Mesma tabela de status do celular (um nome por status, nos dois lugares). */
    status: shared.status,
    itemStatus: (v: string) => lookup(itemStatuses, v),
    pauseReason: (v: string) => lookup(pauseReasons, v),
    qcCheck: (v: string) => lookup(qcChecks, v),
    event: (v: string) => lookup(events, v),
    /** Erro vindo do servidor: traduz se conhecido; senão mantém o texto original. */
    error: (message: string) => {
      const hit = errors.find(([prefix]) => message === prefix || message.startsWith(prefix))
      return hit ? hit[1][pos] : message
    },
    yen: (value: number) => '¥' + value.toLocaleString(tag),
    date: (iso: string) => new Date(iso).toLocaleDateString(tag, { timeZone: 'Asia/Tokyo' }),
    dateTime: (iso: string) =>
      new Date(iso).toLocaleString(tag, { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }),
    time: (iso: string) =>
      new Date(iso).toLocaleTimeString(tag, { hour: '2-digit', minute: '2-digit' }),
  }
}

export type OfficeCopy = ReturnType<typeof officeCopy>

// Exportado só para o teste automático de completude dos dicionários.
export const __dictionaries = { labels, itemStatuses, pauseReasons, qcChecks, events, errors }
