import { demoClient, demoExecutor } from './access.js';
import { openDispute, replyDispute } from './disputes.js';
import { removeFiles, storeFiles } from './files.js';
import { appendDealEvent } from './journal.js';
import { today } from './model.js';
import { migrateParticipants } from './participants.js';
import { reserveStage } from './protection.js';
import { acceptInitialTerms } from './revisions.js';
import { initialData } from './seed.js';
import { draftFromTemplate } from './templates.js';

const stageId = 'w-install';
const stageRoute = `deal/wedding/${stageId}`;
export const demoScenarios = [
  { id: 'start', name: 'Начало сделки', description: 'Бриф, условия, аванс и план работ', route: 'deal/wedding' },
  { id: 'review', name: 'Резерв и приёмка', description: 'Монтаж сдан, 24 000 ₽ ждут приёмки', route: stageRoute },
  { id: 'dispute', name: 'Спор в поддержке', description: 'Резерв удерживается, позиции сторон готовы к рассмотрению', route: stageRoute },
];

function sampleEvent(deal, actor, text, details) {
  return appendDealEvent(deal, actor, text, { ...details, sample: true });
}

export function buildDemoScenario(id, { photos = [], evidence } = {}) {
  const scenario = demoScenarios.find(item => item.id === id);
  if (!scenario) throw new Error('Демосценарий не найден');
  const db = migrateParticipants(initialData());
  const [wedding, ...otherDeals] = db.deals;
  const brief = db.briefs.find(item => item.id === wedding.briefId);
  let deal = { ...wedding, briefSnapshot: structuredClone(brief) };

  if (id === 'start') {
    deal = {
      ...draftFromTemplate(deal, db), id: wedding.id, name: wedding.name, group: wedding.group,
      demoProfileVersion: wedding.demoProfileVersion, status: 'sent', briefSnapshot: deal.briefSnapshot,
    };
    deal = sampleEvent(deal, demoExecutor, 'Исполнитель создал сделку', { type: 'deal_created', toStatus: 'sent' });
    deal = sampleEvent(deal, demoExecutor, 'Создана ссылка-приглашение для заказчика', {
      type: 'client_invited', audience: 'client', recipientId: demoClient.id,
    });
  } else {
    deal = acceptInitialTerms({ ...deal, status: 'sent' }, demoClient.id);
    const stageIndex = deal.stages.findIndex(stage => stage.id === stageId);
    deal.stages = deal.stages.map((stage, index) => index < stageIndex
      ? { ...stage, status: 'accepted', completedDate: stage.completedDate || today() }
      : stage);
    deal = reserveStage(deal, stageId);
    deal.stages = deal.stages.map(stage => stage.id === stageId ? {
      ...stage, status: 'review', submittedAt: new Date().toISOString(),
      values: { 'i-note': 'Монтаж завершён. Две зоны готовы к приёмке.', 'i-photo': photos },
    } : stage);
    deal = sampleEvent(deal, demoClient, 'Зарезервировано 24 000 ₽ по этапу монтажа', {
      type: 'funds_reserved', stageId, amountKopecks: 2_400_000, toStatus: 'reserved',
    });
    deal = sampleEvent(deal, demoExecutor, 'Монтаж передан на приёмку', { type: 'stage_submitted', stageId, toStatus: 'review' });
    if (id === 'dispute') {
      deal = openDispute(deal, stageId, demoClient, {
        reason: 'Результат не соответствует условиям', comment: 'Одна из зон оформлена не полностью.',
        demand: 'Согласовать частичный возврат', files: evidence ? [evidence] : [],
      });
      const disputeId = deal.stages.find(stage => stage.id === stageId).dispute.id;
      deal = sampleEvent(deal, demoClient, 'Спор открыт по этапу монтажа', { type: 'dispute_opened', stageId, disputeId });
      deal = sampleEvent(deal, demoClient, 'Выплата 24 000 ₽ приостановлена', { type: 'payment_paused', stageId, disputeId, amountKopecks: 2_400_000 });
      deal = replyDispute(deal, stageId, demoExecutor, { comment: 'Основная зона готова. Готовы согласовать частичный возврат.' });
      deal = sampleEvent(deal, demoExecutor, 'Исполнитель ответил по спору', { type: 'dispute_response', stageId, disputeId });
    }
  }
  const demoFileIds = [...photos, ...(evidence ? [evidence] : [])].map(file => file.id).filter(Boolean);
  return { db: { ...db, deals: [deal, ...otherDeals], demoFileIds }, route: scenario.route };
}

const demoPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a7hkAAAAASUVORK5CYII=';

export async function prepareDemoScenario(id) {
  if (!demoScenarios.some(item => item.id === id)) throw new Error('Демосценарий не найден');
  if (id === 'start') return buildDemoScenario(id);
  const photoBytes = Uint8Array.from(atob(demoPng), char => char.charCodeAt(0));
  const files = ['Демо-монтаж — зона 1.png', 'Демо-монтаж — зона 2.png'].map(name => new File([photoBytes], name, { type: 'image/png' }));
  if (id === 'dispute') files.push(new File(['Синтетический акт. Одна зона оформлена частично.'], 'Демо-акт.txt', { type: 'text/plain' }));
  const stored = await storeFiles(files);
  try {
    return buildDemoScenario(id, { photos: stored.slice(0, 2), evidence: stored[2] });
  } catch (failure) {
    await removeFiles(stored.map(file => file.id)).catch(() => {});
    throw failure;
  }
}
