import { canReviewStage } from './access.js';
import { hasDispute } from './dispute-state.js';
import { appendDealEvent, settleDealWithJournal, systemActor } from './journal.js';
import { deadline, isAvailable, iso, money, paidKopecks, paymentKopecks } from './model.js';
import { isReserved, releaseStage, reservedPaymentKopecks } from './protection.js';

export const autoAcceptanceHours = 72;
const acceptanceDelay = autoAcceptanceHours * 60 * 60 * 1000;

export function autoAcceptanceDeadline(deal, stage) {
  if (deal.status !== 'active' || stage.status !== 'review' || stage.type === 'payment') return null;
  const terms = deal.versions?.find(version => version.number === deal.version)?.terms;
  if (terms?.stages?.find(item => item.id === stage.id)?.autoAccept !== true) return null;
  const submittedAt = Date.parse(stage.submittedAt);
  return Number.isFinite(submittedAt) ? submittedAt + acceptanceDelay : null;
}

function canAutoAccept(deal, stage, now) {
  const deadline = autoAcceptanceDeadline(deal, stage);
  if (deadline === null || deadline > now || hasDispute(stage) || !isAvailable(deal, stage)) return false;
  if (!isReserved(stage)) return true;
  const reserve = reservedPaymentKopecks(deal, stage);
  return Number.isSafeInteger(reserve) && reserve > 0 && reserve === paymentKopecks(deal, stage);
}

export function releaseAcceptedPayment(deal, stageId, actor) {
  const next = releaseStage(deal, stageId);
  const released = next.stages.find(item => item.id === stageId);
  const gross = paidKopecks(next, released);
  return appendDealEvent(next, actor, `Выплата ${money(gross / 100)} по этапу «${released.name}» подтверждена`, {
    type: 'payment_completed', stageId, amountKopecks: gross, dueDate: deadline(deal, released), fromStatus: 'reserved', toStatus: 'released',
  });
}

export function acceptStageResult(deal, stageId, actor, now = Date.now()) {
  const stage = deal.stages.find(item => item.id === stageId);
  const automatic = actor.role === 'system';
  const allowed = stage && (automatic ? canAutoAccept(deal, stage, now) : canReviewStage(deal, stage, actor) && isAvailable(deal, stage));
  if (!allowed) throw new Error('Этап сейчас недоступен для приёмки');
  const stages = deal.stages.map(item => item.id === stageId ? { ...item, status: 'accepted', completedDate: iso(new Date(now)) } : item);
  const message = `Этап «${stage.name}» ${automatic ? 'принят автоматически' : 'принят'}`;
  const accepted = appendDealEvent({ ...deal, stages }, actor, message, {
    type: 'stage_accepted', stageId, automatic, fromStatus: stage.status, toStatus: 'accepted',
  });
  return isReserved(stage) ? releaseAcceptedPayment(accepted, stageId, actor) : accepted;
}

export function runDueAcceptances(db, now = Date.now()) {
  let changed = false;
  const deals = db.deals.map(deal => {
    let latest = deal;
    for (const stage of deal.stages) {
      const current = latest.stages.find(item => item.id === stage.id);
      if (!canAutoAccept(latest, current, now)) continue;
      latest = settleDealWithJournal(latest, acceptStageResult(latest, stage.id, systemActor, now));
    }
    if (latest !== deal) changed = true;
    return latest;
  });
  return changed ? { ...db, deals } : db;
}
