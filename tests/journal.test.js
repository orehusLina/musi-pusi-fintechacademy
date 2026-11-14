import test from 'node:test';
import assert from 'node:assert/strict';
import { initialData } from '../src/seed.js';
import { demoExecutor } from '../src/access.js';
import { appendDealEvent, caseJournal, normalizeDealEvent, settleDealWithJournal } from '../src/journal.js';

test('new journal events keep their actor, deal, time and case context', () => {
  const deal = initialData().deals[0];
  const updated = appendDealEvent(deal, demoExecutor, 'Спор открыт', {
    type: 'dispute_opened', stageId: 'w-pay', disputeId: 'case-1', toStatus: 'awaiting_response',
  });
  const entry = updated.events[0];
  assert.ok(entry.id && Number.isFinite(Date.parse(entry.createdAt)));
  assert.equal(entry.dealId, deal.id);
  assert.equal(entry.actorId, demoExecutor.id);
  assert.equal(entry.role, 'executor');
  assert.equal(entry.type, 'dispute_opened');
  assert.deepEqual(caseJournal(updated, 'w-pay', 'case-1'), [entry]);
  assert.deepEqual(caseJournal(updated, 'w-pay', 'case-2'), []);
  assert.equal(deal.events.length, 2);
});

test('completion adds exactly one system event to the deal', () => {
  const previous = initialData().deals[0];
  const changed = { ...previous, stages: previous.stages.map(stage => ({ ...stage, status: 'accepted', paid: true })) };
  const done = settleDealWithJournal(previous, changed);
  assert.equal(done.status, 'completed');
  assert.equal(done.events[0].type, 'deal_completed');
  assert.equal(done.events[0].role, 'system');
  assert.equal(done.events[0].fromStatus, 'active');
  assert.equal(settleDealWithJournal(done, done).events.filter(event => event.type === 'deal_completed').length, 1);
});

test('older journal entries keep their original date precision', () => {
  const deal = initialData().deals[0];
  const entry = normalizeDealEvent(deal, { id: 'old', text: 'Клиент согласовал условия сделки', time: '2026-11-01' });
  assert.equal(entry.type, 'deal_agreed');
  assert.equal(entry.actorId, deal.clientId);
  assert.equal(entry.time, '2026-11-01');
  assert.equal(entry.createdAt, undefined);
});
