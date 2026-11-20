import { canAccessDeal } from './access.js';
import { paidAmount, validDate } from './model.js';
import { normalizeDealEvent } from './journal.js';

const eventTypes = new Set([
  'deal_created', 'client_invited', 'brief_completed', 'deal_agreed', 'funds_reserved',
  'stage_submitted', 'stage_accepted', 'revision_requested', 'dispute_opened', 'dispute_resolved',
  'payment_completed', 'payment_refunded', 'deal_completed', 'repeat_deal_created',
]);
const roles = new Set(['client', 'executor', 'operator', 'system']);
const idFields = ['stageId', 'disputeId', 'templateId', 'fromStatus', 'toStatus', 'paymentKind', 'resolution'];
const safeId = value => typeof value === 'string' && /^[a-z0-9][a-z0-9/_-]{0,119}$/i.test(value) ? value : null;
const safeTimestamp = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value)) ? value : null;

export function isRepeatDeal(deals, deal) {
  return deals.some(previous => previous.id !== deal.id && previous.status === 'completed' &&
    previous.executorId === deal.executorId && previous.clientId === deal.clientId && paidAmount(previous) > 0);
}

function projectEvent(deal, entry) {
  const event = normalizeDealEvent(deal, entry);
  const id = safeId(event.id);
  const dealId = safeId(deal.id);
  const occurredAt = safeTimestamp(event.createdAt);
  const localDate = validDate(event.time) ? event.time : null;
  if (!id || !dealId || !eventTypes.has(event.type) || (!occurredAt && !localDate)) return null;

  const params = {};
  for (const field of idFields) {
    const value = safeId(event[field]);
    if (value) params[field] = value;
  }
  if (Number.isSafeInteger(event.amountKopecks) && event.amountKopecks >= 0) params.amountKopecks = event.amountKopecks;
  if (validDate(event.dueDate)) params.dueDate = event.dueDate;
  if (typeof event.automatic === 'boolean') params.automatic = event.automatic;
  if (event.sample === true || (deal.id === 'wedding' && ['e1', 'e2'].includes(id))) params.sample = true;
  if (safeTimestamp(event.briefSubmittedAt)) params.briefSubmittedAt = event.briefSubmittedAt;
  else if (validDate(event.briefSubmittedOn)) params.briefSubmittedOn = event.briefSubmittedOn;
  return { id, type: event.type, userId: safeId(event.actorId), role: roles.has(event.role) ? event.role : null, dealId, occurredAt, localDate, params };
}

export function analyticsExport(deals, actor) {
  const events = [];
  const seen = new Set();
  if (actor?.role === 'executor') for (const deal of deals) {
    if (!canAccessDeal(deal, actor)) continue;
    for (const source of (deal.events || []).slice().reverse()) {
      const event = projectEvent(deal, source);
      if (!event) continue;
      const key = `${event.dealId}/${event.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      events.push(event);
    }
  }
  events.sort((left, right) => (left.occurredAt || left.localDate).localeCompare(right.occurredAt || right.localDate));
  return { schema: 1, events };
}
