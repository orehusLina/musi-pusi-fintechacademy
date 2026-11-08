export const disputeStatusLabels = {
  open: 'Открыт',
  awaiting_response: 'Ожидает ответа второй стороны',
  review: 'На рассмотрении',
  awaiting_materials: 'Запрошены дополнительные материалы',
  expert: 'Передан эксперту',
  resolved: 'Урегулирован',
  closed: 'Закрыт',
};

const activeStatuses = new Set(['open', 'awaiting_response', 'review', 'awaiting_materials', 'expert']);
export const hasDispute = stage => activeStatuses.has(stage?.dispute?.status);
export const disputeBlocksStage = stage => hasDispute(stage) && !stage.dispute.afterPayment;
