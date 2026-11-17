import { uid, today, shiftDays, parseDate } from './model.js';
import { resolveClientId } from './participants.js';
import { initialData } from './seed.js';
import { catalogTemplate, dealTemplates } from './template-catalog.js';

export function shiftProjectDates(deal, changes) {
  const next = {...deal, ...changes};
  if (changes.startDate && deal.startDate && changes.startDate !== deal.startDate) {
    const delta = Math.round((parseDate(changes.startDate) - parseDate(deal.startDate)) / 86400000);
    if (Number.isFinite(delta)) {
      next.stages = deal.stages.map(stage => ({...stage, deadline: stage.deadline.mode === 'date' && stage.deadline.date
        ? {...stage.deadline, date: shiftDays(stage.deadline.date, delta)} : stage.deadline}));
    }
  }
  return next;
}

export function draftFromTemplate(template, db, submission, now = today(), projectDays = 13) {
  const brief = submission?.briefSnapshot || db.briefs.find(item => item.id === submission?.briefId);
  const dateField = brief?.fields.find(field => field.type === 'date');
  const eventDate = submission?.values?.[dateField?.id];
  const draft = shiftProjectDates(structuredClone(template), {startDate: now});
  return {
    ...draft, id: uid(), name: 'Новая сделка', description: '', displayName: undefined, demoProfileVersion: undefined,
    client: submission?.client || 'Демо-заказчик А',
    clientId: resolveClientId(db.deals, submission?.client || 'Демо-заказчик А'),
    executor: 'Демо-исполнитель', executorId: 'elena',
    status: 'draft', version: 1, endDate: eventDate || shiftDays(now, projectDays),
    briefId: submission?.briefId || template.briefId || db.briefs[0]?.id,
    briefValues: structuredClone(submission?.values || {}),
    briefSnapshot: structuredClone(submission?.briefSnapshot || null),
    briefCompletedAt: submission?.date,
    events: [], versions: [], revisionDraft: null, pendingRevision: null, revisionHistory: [],
    acceptedAt: undefined, acceptedBy: undefined,
    stages: draft.stages.map(stage => ({
      ...stage, status: 'pending', paid: false, values: {}, note: '',
      funds: undefined, paymentMethod: undefined, paymentBank: undefined,
      reservedKopecks: undefined, payoutKopecks: undefined, refundedKopecks: undefined,
      completedDate: undefined, submittedAt: undefined, dispute: undefined, disputeHistory: undefined,
    })),
  };
}

export function draftForCatalog(db, templateId, submission, now = today()) {
  const selected = dealTemplates.find(template => template.id === templateId)
    || dealTemplates.find(template => template.briefId === submission?.briefId)
    || dealTemplates[0];
  const source = catalogTemplate(selected, now) || initialData().deals[0];
  const draft = draftFromTemplate(source, db, submission, now, selected.days);
  return { ...draft, templateId: selected.id, group: '', ...(selected.id === 'wedding' ? {} : { description: selected.description }) };
}
