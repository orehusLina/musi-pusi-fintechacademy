import { fullDate, settleDeal, today, uid } from './model.js';

export const systemActor = { role: 'system', id: 'system', name: 'Система' };
const roleLabels = { client: 'Заказчик', executor: 'Исполнитель', operator: 'Оператор', system: 'Система' };

export function appendDealEvent(deal, actor, text, details) {
  const entry = {
    ...details,
    id: uid(),
    dealId: deal.id,
    time: today(),
    createdAt: new Date().toISOString(),
    actorId: actor.id,
    actorName: actor.name,
    role: actor.role,
    text,
  };
  return { ...deal, events: [entry, ...(deal.events || [])] };
}

export function settleDealWithJournal(previous, changed) {
  const result = settleDeal(changed);
  if (previous.status === 'completed' || result.status !== 'completed') return result;
  return appendDealEvent(result, systemActor, 'Сделка завершена', {
    type: 'deal_completed', fromStatus: previous.status, toStatus: result.status,
  });
}

export function normalizeDealEvent(deal, entry) {
  const type = entry.type || (
    /согласовал[аи]? условия сделки/.test(entry.text) ? 'deal_agreed' :
    /^(Оплата |Предоплата |Выплата )/.test(entry.text) ? 'payment_completed' : 'legacy'
  );
  const role = entry.role || (/^(Клиент|Заказчик) /.test(entry.text) ? 'client' :
    /^Исполнитель /.test(entry.text) ? 'executor' : null);
  const name = role === 'client' ? deal.client : role === 'executor' ? deal.executor : roleLabels[role];
  const actorId = role === 'client' ? deal.clientId : role === 'executor' ? deal.executorId : null;
  return { ...entry, type, role, dealId: deal.id, actorId: entry.actorId || actorId, actorName: entry.actorName || name };
}

export function caseJournal(deal, stageId, disputeId) {
  return (deal.events || []).filter(entry => entry.stageId === stageId && entry.disputeId === (disputeId || 'legacy'));
}

export function journalTime(entry) {
  if (entry.createdAt) return new Date(entry.createdAt).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
  return entry.time ? fullDate(entry.time) : '';
}
