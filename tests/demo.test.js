import test from 'node:test';
import assert from 'node:assert/strict';
import { demoClient } from '../src/access.js';
import { acceptStageResult } from '../src/acceptance.js';
import { buildDemoScenario } from '../src/demo.js';
import { fieldsErrors, needsDealBrief, paidAmount, paymentAmount } from '../src/model.js';
import { frozenAmount, reservedAmount } from '../src/protection.js';
import { DEMO_OPERATOR, supportCases } from '../src/support.js';

test('the start scenario resets the brief, stages, money and history for a 60,000-ruble deal', () => {
  const { db, route } = buildDemoScenario('start');
  const deal = db.deals[0];
  assert.equal(route, 'deal/wedding');
  assert.equal(deal.status, 'sent');
  assert.equal(deal.price, 60000);
  assert.ok(needsDealBrief(deal));
  assert.equal(paidAmount(deal), 0);
  assert.deepEqual(deal.stages.filter(stage => stage.payment.mode !== 'none').map(stage => paymentAmount(deal, stage)), [18000, 24000, 18000]);
  assert.ok(deal.events.every(event => event.sample));
  deal.stages[0].status = 'accepted';
  assert.equal(buildDemoScenario('start').db.deals[0].stages[0].status, 'pending');
});

test('review and dispute scenarios share the same reserved amount and hold payout during the dispute', () => {
  const photos = [{ id: 'photo-1' }, { id: 'photo-2' }];
  const review = buildDemoScenario('review', { photos });
  const deal = review.db.deals[0];
  const stage = deal.stages.find(item => item.id === 'w-install');
  assert.deepEqual(fieldsErrors(stage.fields, stage.values), {});
  assert.equal(reservedAmount(deal), 24000);
  assert.equal(paidAmount(acceptStageResult(deal, stage.id, demoClient)), 42000);
  const dispute = buildDemoScenario('dispute', { photos, evidence: { id: 'proof' } });
  assert.equal(frozenAmount(dispute.db.deals[0]), 24000);
  assert.throws(() => acceptStageResult(dispute.db.deals[0], stage.id, demoClient));
  const [entry] = supportCases(dispute.db.deals, DEMO_OPERATOR);
  assert.equal(entry.dispute.status, 'review');
  assert.equal(entry.dispute.files[0].id, 'proof');
  assert.deepEqual(dispute.db.demoFileIds, ['photo-1', 'photo-2', 'proof']);
});
