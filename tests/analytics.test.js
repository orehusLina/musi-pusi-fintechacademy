import test from 'node:test';
import assert from 'node:assert/strict';
import { demoClient, demoExecutor } from '../src/access.js';
import { analyticsExport, isRepeatDeal } from '../src/analytics.js';
import { appendDealEvent } from '../src/journal.js';
import { initialData } from '../src/seed.js';

test('analytics projects typed local events and only the permitted parameters', () => {
  const { deals } = initialData();
  const deal = appendDealEvent(deals[0], demoClient, 'Секретный комментарий', {
    type: 'payment_completed', stageId: 'w-install', amountKopecks: 2_400_000, dueDate: '2026-11-17',
    clientEmail: 'private@example.test', actorName: 'Личное имя', files: [{ id: 'file' }],
  });
  deal.events.push(deal.events[0]);
  const foreign = appendDealEvent(deals.find(item => item.id === 'photo'), demoClient, 'Чужая сделка', { type: 'deal_created' });
  const exported = analyticsExport([deal, foreign], demoExecutor);
  assert.equal(exported.events.filter(item => item.id === deal.events[0].id).length, 1);
  const entry = exported.events.find(item => item.id === deal.events[0].id);
  assert.equal(entry.userId, demoClient.id);
  assert.equal(entry.role, 'client');
  assert.equal(entry.dealId, deal.id);
  assert.ok(entry.occurredAt);
  assert.deepEqual(entry.params, { stageId: 'w-install', amountKopecks: 2_400_000, dueDate: '2026-11-17' });
  assert.ok(exported.events.some(event => event.params.sample === true));
  assert.doesNotMatch(JSON.stringify(exported), /Секретный|private@example|Личное имя|Чужая сделка|files/);
  assert.deepEqual(analyticsExport([deal], demoClient).events, []);
});

test('a repeat deal requires a different completed and paid deal with the same parties', () => {
  const previous = { ...initialData().deals[0], status: 'completed' };
  const next = { ...previous, id: 'next', status: 'sent' };
  assert.equal(isRepeatDeal([previous], next), true);
  assert.equal(isRepeatDeal([previous], { ...next, clientId: 'another' }), false);
  assert.equal(isRepeatDeal([previous], { ...next, executorId: 'another' }), false);
  assert.equal(isRepeatDeal([{ ...previous, status: 'active' }], next), false);
  assert.equal(isRepeatDeal([{ ...previous, stages: previous.stages.map(stage => ({ ...stage, paid: false })) }], next), false);
  assert.equal(isRepeatDeal([previous], previous), false);
});
