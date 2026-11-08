import { hasDispute } from './dispute-state.js';
import { applyDisputeResolution, availableDisputeResolutions, prepareDisputeResolution } from './disputes.js';
import { paidKopecks, paymentKopecks } from './model.js';
import { reservedPaymentKopecks } from './protection.js';

export const DEMO_OPERATOR = { role: 'operator', id: 'vtb-support-demo', name: 'Оператор ВТБ' };

function requireOperator(actor) {
  if (actor?.role !== DEMO_OPERATOR.role || actor.id !== DEMO_OPERATOR.id) {
    throw new Error('Действие доступно оператору поддержки');
  }
}

export const supportCaseId = dispute => dispute.id || 'legacy';

export function supportCases(deals, actor, now = Date.now()) {
  requireOperator(actor);
  const cases = [];
  for (const deal of deals) {
    if (!['active', 'completed'].includes(deal.status)) continue;
    for (const stage of deal.stages) {
      for (const dispute of [stage.dispute, ...(stage.disputeHistory || [])].filter(Boolean)) {
        const current = dispute === stage.dispute;
        const deadline = dispute.reviewBy || dispute.respondBy;
        const priority = dispute.afterPayment || (current && hasDispute(stage) && deadline && Date.parse(deadline) < now) ? 'high' : 'normal';
        const distributed = dispute.decision ? dispute.decision.payout + dispute.decision.refund : 0;
        const currentAmount = current ? reservedPaymentKopecks(deal, stage) || paidKopecks(deal, stage) : 0;
        const amount = dispute.amount ?? (distributed || currentAmount || paymentKopecks(deal, stage));
        cases.push({ deal, stage, dispute, current, deadline, priority, amount, id: supportCaseId(dispute) });
      }
    }
  }
  return cases.sort((a, b) => Number(b.priority === 'high') - Number(a.priority === 'high') ||
    (b.dispute.opened || '').localeCompare(a.dispute.opened || ''));
}

function findCase(deal, stageId, caseId, actor, assigned = true) {
  requireOperator(actor);
  const stage = deal.stages.find(item => item.id === stageId);
  const dispute = stage?.dispute;
  if (!dispute || supportCaseId(dispute) !== caseId || !['active', 'completed'].includes(deal.status)) {
    throw new Error('Обращение недоступно');
  }
  if (assigned && dispute.operatorId !== actor.id) throw new Error('Сначала возьмите обращение в работу');
  return stage;
}

function updateCase(deal, stage, changes) {
  return { ...deal, stages: deal.stages.map(item => item.id === stage.id
    ? { ...item, dispute: { ...stage.dispute, ...changes } }
    : item) };
}

export function takeSupportCase(deal, stageId, caseId, actor) {
  const stage = findCase(deal, stageId, caseId, actor, false);
  if (!hasDispute(stage) || stage.dispute.operatorId) throw new Error('Обращение уже назначено или завершено');
  return updateCase(deal, stage, { operatorId: actor.id, operatorName: actor.name, assignedAt: new Date().toISOString() });
}

export function requestSupportMaterials(deal, stageId, caseId, actor, { target, comment }) {
  const stage = findCase(deal, stageId, caseId, actor);
  if (!hasDispute(stage) || !canDecideSupportCase(stage.dispute) || stage.dispute.status === 'awaiting_materials') {
    throw new Error('Запрос материалов сейчас недоступен');
  }
  if (!['client', 'executor'].includes(target) || !comment?.trim()) throw new Error('Укажите получателя и нужные материалы');
  return updateCase(deal, stage, { status: 'awaiting_materials', materialRequest: { target, comment: comment.trim(), operatorId: actor.id } });
}

export function sendSupportCaseToExpert(deal, stageId, caseId, actor, comment) {
  const stage = findCase(deal, stageId, caseId, actor);
  if (!hasDispute(stage) || stage.dispute.status === 'expert') throw new Error('Передача эксперту сейчас недоступна');
  if (!comment?.trim()) throw new Error('Укажите причину передачи эксперту');
  return updateCase(deal, stage, { status: 'expert', expertNote: comment.trim(), materialRequest: null, proposal: null });
}

export function canDecideSupportCase(dispute, now = Date.now()) {
  if (dispute.status === 'review' || (dispute.status === 'open' && dispute.reply)) return true;
  if (dispute.status === 'expert' && (dispute.reply || dispute.responses?.length)) return true;
  const deadline = dispute.status === 'awaiting_materials' ? dispute.reviewBy : dispute.respondBy;
  return deadline ? Date.parse(deadline) <= now : false;
}

export function supportResolutionChoices(deal, stage) {
  const options = availableDisputeResolutions(deal, stage);
  return reservedPaymentKopecks(deal, stage) > 0 ? options : [...options, 'reviewed'];
}

export function previewSupportDecision(deal, stageId, caseId, actor, input) {
  const stage = findCase(deal, stageId, caseId, actor);
  if (!hasDispute(stage) || !canDecideSupportCase(stage.dispute) || !supportResolutionChoices(deal, stage).includes(input.kind)) {
    throw new Error('Решение пока недоступно для этого обращения');
  }
  return prepareDisputeResolution(deal, stage, input);
}

export function decideSupportCase(deal, stageId, caseId, actor, confirmed) {
  const current = previewSupportDecision(deal, stageId, caseId, actor, { ...confirmed, amount: confirmed.payout });
  if (current.payout !== confirmed.payout || current.refund !== confirmed.refund) {
    throw new Error('Суммы изменились. Проверьте расчёт ещё раз');
  }
  return applyDisputeResolution(deal, findCase(deal, stageId, caseId, actor), current, actor);
}

export function closeSupportCase(deal, stageId, caseId, actor) {
  const stage = findCase(deal, stageId, caseId, actor);
  if (stage.dispute.status !== 'resolved') throw new Error('Сначала зафиксируйте решение по обращению');
  return updateCase(deal, stage, { status: 'closed', closed: new Date().toISOString() });
}
