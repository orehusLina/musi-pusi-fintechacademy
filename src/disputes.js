import { isAvailable, isPaymentSettled, today, uid } from './model.js';
import { hasDispute } from './dispute-state.js';
import { reservedPaymentKopecks, settleReservedStage } from './protection.js';

export const disputeResolutionLabels = {
  payout: 'Выплата исполнителю',
  refund: 'Возврат заказчику',
  split: 'Частичная выплата и частичный возврат',
  rework: 'Согласованная доработка',
  withdrawn: 'Обращение отозвано',
};

export const otherParty = role => role === 'client' ? 'executor' : 'client';
export const disputeInitiator = dispute => dispute.openedBy || 'client';

function requireParticipant(deal, actor) {
  const expectedId = actor?.role === 'client' ? deal.clientId : actor?.role === 'executor' ? deal.executorId : null;
  if (!expectedId || actor.id !== expectedId) throw new Error('Действие доступно только участникам сделки');
}

function businessDaysAfter(date, days) {
  const result = new Date(date);
  while (days > 0) {
    result.setUTCDate(result.getUTCDate() + 1);
    if (result.getUTCDay() !== 0 && result.getUTCDay() !== 6) days -= 1;
  }
  return result.toISOString();
}

function updateStage(deal, stage, changes) {
  return { ...deal, stages: deal.stages.map(item => item.id === stage.id ? { ...item, ...changes } : item) };
}

function activeStage(deal, id, actor) {
  requireParticipant(deal, actor);
  const stage = deal.stages.find(item => item.id === id);
  if (!hasDispute(stage)) throw new Error('Активный спор не найден');
  return stage;
}

export function canOpenDispute(deal, stage) {
  if (!stage || hasDispute(stage) || stage.dispute?.status === 'resolved') return false;
  return isAvailable(deal, stage) || (['active', 'completed'].includes(deal.status) && isPaymentSettled(stage));
}

export function openDispute(deal, id, actor, { reason, comment, demand, files = [] }) {
  requireParticipant(deal, actor);
  const stage = deal.stages.find(item => item.id === id);
  if (!stage || !canOpenDispute(deal, stage)) throw new Error('Этап сейчас недоступен для открытия спора');
  if (!reason?.trim() || !comment?.trim() || !demand?.trim()) throw new Error('Укажите причину, описание и требование');

  const now = new Date();
  return updateStage(deal, stage, {
    disputeHistory: stage.dispute ? [...(stage.disputeHistory || []), stage.dispute] : stage.disputeHistory,
    dispute: {
      id: uid(), status: 'awaiting_response', openedBy: actor.role, openedById: actor.id,
      reason: reason.trim(), comment: comment.trim(), demand: demand.trim(), files: structuredClone(files),
      opened: now.toISOString(), respondBy: new Date(now.getTime() + 48 * 60 * 60 * 1000).toISOString(),
      reviewFrom: businessDaysAfter(now, 5), reviewBy: businessDaysAfter(now, 10),
      afterPayment: isPaymentSettled(stage),
    },
  });
}

export function canReplyToDispute(dispute, role) {
  if (dispute.status === 'awaiting_materials') return dispute.materialRequest?.target === role;
  return (dispute.status === 'awaiting_response' || (dispute.status === 'open' && !dispute.reply)) &&
    otherParty(disputeInitiator(dispute)) === role;
}

export function replyDispute(deal, id, actor, { comment, files = [] }) {
  const stage = activeStage(deal, id, actor);
  const dispute = stage.dispute;
  if (!canReplyToDispute(dispute, actor.role)) throw new Error('Сейчас ответ ожидается от другой стороны');
  if (!comment?.trim() && !files.length) throw new Error('Добавьте комментарий или материалы');

  const response = { role: actor.role, actorId: actor.id, comment: comment?.trim() || '', files: structuredClone(files), at: new Date().toISOString() };
  const responses = [...(dispute.responses || []), response];
  return updateStage(deal, stage, { dispute: { ...dispute, status: 'review', responses, materialRequest: null } });
}

export const canDiscussResolution = dispute => dispute.status === 'review' || (dispute.status === 'open' && Boolean(dispute.reply));

export function requestDisputeMaterials(deal, id, actor, comment) {
  const stage = activeStage(deal, id, actor);
  if (!canDiscussResolution(stage.dispute) || stage.dispute.proposal) throw new Error('Запрос материалов сейчас недоступен');
  if (!comment?.trim()) throw new Error('Укажите, какие материалы нужны');
  return updateStage(deal, stage, { dispute: {
    ...stage.dispute, status: 'awaiting_materials', materialRequest: { target: otherParty(actor.role), comment: comment.trim() },
  } });
}

export function escalateDispute(deal, id, actor) {
  const stage = activeStage(deal, id, actor);
  if (stage.dispute.status === 'expert') throw new Error('Обращение уже передано эксперту');
  return updateStage(deal, stage, { dispute: { ...stage.dispute, status: 'expert', proposal: null, materialRequest: null } });
}

export function availableDisputeResolutions(deal, stage) {
  if (stage.dispute.afterPayment) return [];
  const reserve = reservedPaymentKopecks(deal, stage);
  return [...(reserve > 0 ? ['payout', 'refund'] : []), ...(reserve > 1 ? ['split'] : []), ...(stage.type === 'payment' ? [] : ['rework'])];
}

export function proposeDisputeResolution(deal, id, actor, { kind, amount, comment }) {
  const stage = activeStage(deal, id, actor);
  const dispute = stage.dispute;
  if (!canDiscussResolution(dispute) || dispute.proposal || !availableDisputeResolutions(deal, stage).includes(kind)) {
    throw new Error('Этот вариант урегулирования сейчас недоступен');
  }
  if (!comment?.trim()) throw new Error('Укажите обоснование решения');
  const reserve = reservedPaymentKopecks(deal, stage);
  if (kind === 'split' && (!Number.isSafeInteger(amount) || amount <= 0 || amount >= reserve)) {
    throw new Error('Частичная выплата должна быть больше нуля и меньше резерва');
  }
  const payout = kind === 'payout' ? reserve : kind === 'split' ? amount : 0;
  return updateStage(deal, stage, { dispute: { ...dispute, proposal: {
    id: uid(), kind, payout, refund: kind === 'rework' ? 0 : reserve - payout,
    proposedBy: actor.role, proposedById: actor.id, comment: comment.trim(),
  } } });
}

export function answerDisputeResolution(deal, id, actor, proposalId, accept) {
  const stage = activeStage(deal, id, actor);
  const dispute = stage.dispute;
  const proposal = dispute.proposal;
  if (!canDiscussResolution(dispute) || !proposal || proposal.id !== proposalId || actor.role === proposal.proposedBy) {
    throw new Error('Предложение недоступно для ответа');
  }
  if (!accept) return updateStage(deal, stage, { dispute: { ...dispute, proposal: null } });

  const rework = proposal.kind === 'rework';
  const resolved = updateStage(deal, stage, {
    status: rework ? 'pending' : 'accepted',
    completedDate: rework ? undefined : stage.completedDate || today(),
    note: rework ? proposal.comment : stage.note,
    dispute: { ...dispute, status: 'resolved', proposal: null, resolution: proposal.kind,
      decision: { ...proposal, acceptedBy: actor.role, acceptedById: actor.id, at: new Date().toISOString() } },
  });
  if (rework) return resolved;
  if (proposal.payout + proposal.refund !== reservedPaymentKopecks(deal, stage)) {
    throw new Error('Резерв изменился. Согласуйте распределение заново');
  }
  return settleReservedStage(resolved, id, proposal.payout);
}

export function closeDispute(deal, id, actor) {
  requireParticipant(deal, actor);
  const stage = deal.stages.find(item => item.id === id);
  const dispute = stage?.dispute;
  if (!dispute || (!hasDispute(stage) && dispute.status !== 'resolved')) throw new Error('Спор уже закрыт');
  if (hasDispute(stage) && disputeInitiator(dispute) !== actor.role) throw new Error('Отозвать спор может только его инициатор');
  return updateStage(deal, stage, { dispute: {
    ...dispute, status: 'closed', resolution: dispute.resolution || 'withdrawn', proposal: null, materialRequest: null,
    closed: new Date().toISOString(),
  } });
}
