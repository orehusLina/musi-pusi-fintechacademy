import { today, paymentKopecks, isAvailable, isPaymentSettled } from './model.js';
import { disputeBlocksStage } from './dispute-state.js';
export const isReserved = stage => stage.funds === 'reserved' && !isPaymentSettled(stage);
export const reservedPaymentKopecks = (deal, stage) => isReserved(stage) ? (stage.reservedKopecks ?? paymentKopecks(deal, stage)) : 0;
export const reservedAmount = deal => deal.stages.reduce((sum, stage) => sum + reservedPaymentKopecks(deal, stage), 0) / 100;
export const frozenAmount = deal => deal.stages.reduce((sum, stage) => sum + (disputeBlocksStage(stage) ? reservedPaymentKopecks(deal, stage) : 0), 0) / 100;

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
  if (disputeBlocksStage(stage)) return 'Приостановлен из-за спора';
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
  const reserved = reservedPaymentKopecks(deal, stage);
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
