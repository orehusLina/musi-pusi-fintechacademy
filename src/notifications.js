import { canAccessDeal, demoClient } from './access.js';
import { deadline, isAvailable, money, needsDealBrief, paymentAmount, shiftDays, today } from './model.js';
import { canFundStage, canPayStage } from './protection.js';

const notifyTypes = new Set([
  'client_invited', 'brief_completed', 'deal_agreed', 'revision_proposed', 'revision_accepted', 'revision_declined',
  'funds_reserved', 'stage_submitted', 'stage_accepted', 'revision_requested', 'payment_completed', 'payment_refunded', 'payment_paused',
  'dispute_opened', 'dispute_response', 'dispute_materials_requested', 'dispute_escalated', 'dispute_resolved', 'dispute_closed', 'deal_completed',
]);

function reminder(deal, type, text, time, stageId, occurrence) {
  return { id: `reminder/${deal.id}/${type}/${stageId || deal.version}/${occurrence}`, type, text, time, deal, stageId };
}

export function notificationItems(deals, actor, briefs = [], currentDate = today()) {
  const items = [];
  const horizon = shiftDays(currentDate, 2);
  for (const deal of deals) {
    if (!canAccessDeal(deal, actor)) continue;
    for (const entry of deal.events || []) {
      if (!notifyTypes.has(entry.type) && entry.type !== 'legacy') continue;
      if (entry.audience && entry.audience !== actor.role) continue;
      if (entry.recipientId && entry.recipientId !== actor.id) continue;
      if (entry.actorId === actor.id && entry.role === actor.role) continue;
      items.push({ ...entry, deal });
    }
    if (actor.role === 'client' && deal.status === 'sent') {
      const brief = deal.briefSnapshot || briefs.find(item => item.id === deal.briefId);
      const pending = needsDealBrief(deal, brief);
      items.push(reminder(deal, pending ? 'brief_required' : 'terms_required', pending ? 'Заполните бриф сделки' : 'Согласуйте условия сделки',
        deal.events?.find(entry => entry.type === 'client_invited')?.time || deal.startDate || currentDate, null, brief?.id || 'initial'));
    }
    if (deal.status !== 'active') continue;
    for (const stage of deal.stages) {
      const due = deadline(deal, stage);
      const upcoming = due && due >= currentDate && due <= horizon;
      if (upcoming && stage.type !== 'payment' && stage.owner === actor.role && stage.status === 'pending' && isAvailable(deal, stage)) {
        items.push(reminder(deal, 'stage_due', `Приближается срок этапа «${stage.name}»`, due, stage.id, due));
      }
      if (actor.role !== 'client' || !canFundStage(deal, stage) || (due && due > horizon)) continue;
      const payable = canPayStage(deal, stage);
      const amount = money(paymentAmount(deal, stage));
      items.push(reminder(deal, payable ? 'payment_due' : 'reservation_required',
        `${payable ? 'Оплатите' : 'Зарезервируйте'} ${amount} по этапу «${stage.name}»`,
        due || deal.startDate || currentDate, stage.id, due || deal.version));
    }
  }
  return items.sort((left, right) => (right.createdAt || right.time || '').localeCompare(left.createdAt || left.time || ''));
}

export const notificationReadKey = actor => `${actor.role}/${actor.id}`;

export function readNotificationIds(db, actor) {
  const legacy = actor.role === 'executor' || actor.id === demoClient.id ? db.readEvents?.[actor.role] : [];
  return db.readEvents?.[notificationReadKey(actor)] || legacy || [];
}

export function markNotificationsRead(db, actor, ids) {
  const read = new Set([...readNotificationIds(db, actor), ...ids]);
  return { ...db, readEvents: { ...db.readEvents, [notificationReadKey(actor)]: [...read] } };
}
