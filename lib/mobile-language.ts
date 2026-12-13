import type { OperationalRole } from '@/app/api/roles/constants'

export const mobileLanguages = { pt: 'Português', ja: '日本語', en: 'English' }
export type MobileLanguage = keyof typeof mobileLanguages

export function isMobileLanguage(value: unknown): value is MobileLanguage {
  return typeof value === 'string' && Object.hasOwn(mobileLanguages, value)
}

const labels = {
  language: ['Idioma do app', 'アプリの言語', 'App language'],
  languageError: ['Não foi possível salvar o idioma. Tente novamente.', '言語を保存できませんでした。もう一度お試しください。', 'Could not save your language. Try again.'],
  profile: ['Perfil', 'プロフィール', 'Profile'],
  home: ['Início', 'ホーム', 'Home'],
  queue: ['Fila', '作業一覧', 'Queue'],
  history: ['Histórico', '履歴', 'History'],
  role: ['Funções', '担当', 'Roles'],
  technician: ['Técnico', '技術者', 'Technician'],
  currentOperation: ['Operação atual', '現在の案件グループ', 'Current operation'],
  switchOperation: ['Trocar operação', '案件グループを切り替える', 'Switch operation'],
  operationChanged: ['Operação alterada', '案件グループを切り替えました', 'Operation changed'],
  active: ['ativo', '選択中', 'active'],
  more: ['Mais', 'その他', 'More'],
  switchAccount: ['Trocar de conta', 'アカウントを切り替える', 'Switch account'],
  fullApp: ['Abrir ERP completo', 'ERPを開く', 'Open full ERP'],
  selectOperation: ['Selecionar operação', '案件グループを選択', 'Select operation'],
  selectRole: ['Trabalhar como', '担当を選択', 'Work as'],
  welcome: ['Olá', 'こんにちは', 'Hello'],
  unlinked: ['Conta não vinculada', 'アカウントが未連携です', 'Account not linked'],
  linkHelp: ['Peça ao administrador para vincular seu usuário a um técnico no ERP.', '管理者にアカウントと技術者情報の連携を依頼してください。', 'Ask your administrator to link your account to a technician in the ERP.'],
  enter: ['Entrar', '開始する', 'Continue'],
  working: ['Aguarde…', 'お待ちください…', 'Please wait…'],
  simple: ['Modo simples', 'シンプルモード', 'Simple mode'],
  withQc: ['Com conferência', '検査あり', 'Inspection required'],
  withoutQc: ['Sem conferência', '検査なし', 'Inspection waived'],
  search: ['Buscar por placa…', 'ナンバーで検索…', 'Search by plate…'],
  clearSearch: ['Limpar busca', '検索をクリア', 'Clear search'],
  results: ['Resultado', '検索結果', 'Search results'],
  queued: ['Na fila', '待機中', 'In queue'],
  empty: ['Nenhuma OS em aberto', '対応中の作業指示はありません', 'No open work orders'],
  noResults: ['Nenhuma OS com placa', '該当するナンバーの作業指示はありません', 'No work orders for plate'],
  back: ['Voltar', '戻る', 'Back'],
  workOrder: ['Ordem de serviço', '作業指示', 'Work order'],
  caseNumber: ['Caso', '案件', 'Case'],
  notes: ['Observações', '備考', 'Notes'],
  returnReason: ['Motivo da devolução', '差し戻し理由', 'Reason for return'],
  repairParts: ['Peças a reparar', '修理する部位', 'Parts to repair'],
  dents: ['amassados', '凹み', 'dents'],
  dentOne: ['amassado', '凹み', 'dent'],
  newEvaluation: ['Nova avaliação', '新規評価', 'New evaluation'],
  newEvaluationHelp: ['Escolha o carro (caso) que você vai avaliar. O escritório define os preços depois.', '評価する車両（案件）を選んでください。金額は事務所が後で設定します。', 'Pick the car (case) you will evaluate. The office sets prices later.'],
  chooseCase: ['Carro / caso', '車両／案件', 'Car / case'],
  chooseCasePh: ['Selecione…', '選択…', 'Select…'],
  noCasesForEvaluation: ['Nenhum caso disponível para avaliação nesta operação. Peça ao escritório para cadastrar o caso.', 'この案件グループに評価できる案件がありません。事務所に案件登録を依頼してください。', 'No cases available for evaluation in this operation. Ask the office to register the case.'],
  startEvaluation: ['Iniciar avaliação', '評価を開始', 'Start evaluation'],
  evaluationError: ['Não foi possível iniciar a avaliação.', '評価を開始できませんでした。', 'Could not start the evaluation.'],
  noPartsListed: ['Nenhuma peça cadastrada nesta OS.', 'この作業指示に部位は登録されていません。', 'No parts listed on this work order.'],
  returnParts: ['Peças a corrigir', '手直し箇所', 'Parts to fix'],
  returnWholeVehicle: ['Veículo inteiro', '車両全体', 'Whole vehicle'],
  resendForInspection: ['Enviar para conferência', '再検査に提出', 'Send for inspection'],
  start: ['Iniciar reparo', '修理を開始', 'Start repair'],
  finish: ['Finalizar reparo', '修理を完了', 'Finish repair'],
  repairDone: ['Reparo concluído', '修理完了', 'Repair complete'],
  repairError: ['Não foi possível atualizar a ordem. Tente novamente.', '作業指示を更新できませんでした。もう一度お試しください。', 'Could not update the work order. Try again.'],
} satisfies Record<string, [string, string, string]>

const statuses: Record<string, [string, string, string]> = {
  waiting: ['Aguardando início', '作業開始待ち', 'Waiting to start'],
  in_progress: ['Em reparo', '修理中', 'In repair'],
  paused: ['Pausado', '一時停止中', 'Paused'],
  waiting_qc: ['Aguardando conferência', '検査待ち', 'Awaiting inspection'],
  qc_rejected: ['Devolvida para correção', '手直し待ち', 'Returned for correction'],
  completed: ['Concluído', '完了', 'Completed'],
  ready_to_invoice: ['Pronto para faturar', '請求準備完了', 'Ready to invoice'],
  invoiced: ['Faturado', '請求済み', 'Invoiced'],
  cancelled: ['Cancelado', 'キャンセル済み', 'Cancelled'],
}

const roles: Record<OperationalRole, [string, string, string]> = {
  pdr_tech: ['Técnico PDR', 'PDR技術者', 'PDR technician'],
  inspector: ['Inspetor', '検査担当', 'Inspector'],
  assembler: ['Montador', '組付担当', 'Assembler'],
  supervisor: ['Supervisor', '現場責任者', 'Supervisor'],
  financial: ['Financeiro', '経理担当', 'Finance'],
  admin: ['Administrador', '管理者', 'Administrator'],
}

const index = { pt: 0, ja: 1, en: 2 } as const

export function mobileCopy(language: MobileLanguage) {
  const pos = index[language]
  return {
    t: (key: keyof typeof labels) => labels[key][pos],
    status: (value: string) => Object.hasOwn(statuses, value) ? statuses[value][pos] : value,
    role: (value: OperationalRole) => roles[value][pos],
  }
}
