import { today, shiftDays, paymentKopecks, isAvailable, isPaymentSettled } from './model.js';
export const hasDispute = s => s.dispute?.status === 'open';
export const isReserved = stage => stage.funds === 'reserved' && !isPaymentSettled(stage);
const reserveKopecks = (deal, stage) => stage.reservedKopecks ?? paymentKopecks(deal, stage);
export const reservedAmount = deal => deal.stages.reduce((sum, stage) => sum + (isReserved(stage) ? reserveKopecks(deal, stage) : 0), 0) / 100;
export const frozenAmount = deal => deal.stages.reduce((sum, stage) => sum + (isReserved(stage) && hasDispute(stage) ? reserveKopecks(deal, stage) : 0), 0) / 100;

const paymentConditionMet = stage => stage.type === 'payment' || stage.payment.trigger === 'before' ||
  stage.status === 'accepted' || (stage.payment.trigger === 'delivery' && stage.status === 'review');

export function paymentConditionLabel(stage) {
  if (stage.type === 'payment' && stage.deps.length) return 'После завершения предыдущих этапов';
  if (stage.type === 'payment' || stage.payment.trigger === 'before') return 'До начала работы';
  return stage.payment.trigger === 'delivery' ? 'После передачи результата' : 'После приёмки';
}

function updateStage(deal, stage, changes) {
  return { ...deal, stages: deal.stages.map(item => item.id === stage.id ? { ...item, ...changes } : item) };
}

export function canFundStage(deal, stage) {
  if (!stage || !isAvailable(deal, stage) || isPaymentSettled(stage) || isReserved(stage)) return false;
  const amount = paymentKopecks(deal, stage);
  return Number.isSafeInteger(amount) && amount > 0;
}

export const canPayStage = (deal, stage) => canFundStage(deal, stage) && paymentConditionMet(stage);
export const canReleaseStage = (deal, stage) => Boolean(stage && isReserved(stage) && isAvailable(deal, stage) && paymentConditionMet(stage));

export function paymentStatus(deal, stage) {
  if (stage.funds === 'refunded') return 'Возвращён';
  if (stage.funds === 'split') return 'Частично выплачен и возвращён';
  if (stage.paid) return 'Выплачен';
  if (hasDispute(stage)) return 'Приостановлен из-за спора';
  if (canReleaseStage(deal, stage)) return 'Готов к выплате';
  if (isReserved(stage)) return stage.status === 'review' ? 'Ожидает приёмки' : 'Средства зарезервированы';
  return 'Ожидает внесения средств';
}

export function reserveStage(deal, id, method = 'sbp', bank = 'ВТБ') {
  const stage = deal.stages.find(item => item.id === id);
  if (!canFundStage(deal, stage)) throw new Error('Резервирование сейчас недоступно');
  return updateStage(deal, stage, {
    funds: 'reserved', reservedKopecks: paymentKopecks(deal, stage), paymentMethod: method, paymentBank: bank,
    ...(stage.type === 'payment' ? { status: 'accepted', completedDate: stage.completedDate || today() } : {}),
  });
}

export function payStage(deal, id, method, bank) {
  const stage = deal.stages.find(item => item.id === id);
  if (!canPayStage(deal, stage)) throw new Error('Оплата сейчас недоступна');
  return releaseStage(reserveStage(deal, id, method, bank), id);
}

export function releaseStage(deal, id) {
  const stage = deal.stages.find(item => item.id === id);
  if (!canReleaseStage(deal, stage)) throw new Error('Выплата недоступна: проверьте условие оплаты, резерв и статус спора');
  return settleReservedStage(deal, id, paymentKopecks(deal, stage));
}

export function settleReservedStage(deal, id, payout) {
  const stage = deal.stages.find(item => item.id === id);
  if (!stage || !isReserved(stage) || !isAvailable(deal, stage) || (payout > 0 && !paymentConditionMet(stage))) {
    throw new Error('Расчёт из резерва сейчас недоступен');
  }
  const reserved = reserveKopecks(deal, stage);
  if (!Number.isSafeInteger(reserved) || reserved <= 0 || reserved !== paymentKopecks(deal, stage) ||
      !Number.isSafeInteger(payout) || payout < 0 || payout > reserved) {
    throw new Error('Сумма расчёта не соответствует резерву этапа');
  }
  const refunded = reserved - payout;
  return updateStage(deal, stage, {
    funds: refunded === 0 ? 'released' : payout === 0 ? 'refunded' : 'split',
    paid: payout > 0, reservedKopecks: reserved, payoutKopecks: payout, refundedKopecks: refunded,
  });
}
export function openDispute(deal,id,{reason,comment,files=[]}) {
  const stage=deal.stages.find(s=>s.id===id);
  if (!stage || deal.status!=='active' || !isAvailable(deal,stage) || isPaymentSettled(stage) || hasDispute(stage) || !reason || !comment.trim()) throw new Error('Укажите причину и комментарий к доступному неоплаченному этапу');
  return {...deal,stages:deal.stages.map(s=>s.id===id?{...s,dispute:{status:'open',reason,comment:comment.trim(),files,opened:today(),respondBy:shiftDays(today(),3),reply:'',previousStatus:s.status}}:s)};
}
export function replyDispute(deal,id,reply) {
  if (!reply.trim()) throw new Error('Опишите ваше решение');
  if (!hasDispute(deal.stages.find(s=>s.id===id)||{})) throw new Error('Спор уже закрыт');
  return {...deal,stages:deal.stages.map(s=>s.id===id?{...s,dispute:{...s.dispute,reply:reply.trim(),replied:today()}}:s)};
}
export function closeDispute(deal,id,rework=false) {
  const stage=deal.stages.find(s=>s.id===id);
  if (!stage || !hasDispute(stage)) throw new Error('Спор уже закрыт');
  return {...deal,stages:deal.stages.map(s=>s.id===id?{...s,status:rework?'pending':s.dispute.previousStatus,completedDate:rework?undefined:s.completedDate,note:rework?s.dispute.comment:s.note,dispute:{...s.dispute,status:'closed',resolution:rework?'rework':'withdrawn',closed:today()}}:s)};
}
