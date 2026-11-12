import test from 'node:test';
import assert from 'node:assert/strict';
import { canAccessDeal, canReviewStage, demoClient, demoExecutor, exportDeals } from '../src/access.js';
import { initialData } from '../src/seed.js';
import { DEMO_OPERATOR } from '../src/support.js';

test('deal exports follow the selected cabinet and omit private revision drafts for clients', () => {
  const { deals } = initialData();
  deals[0].revisionDraft = { reason: 'Черновик исполнителя' };
  deals.push({ ...deals[0], id: 'draft', status: 'draft' });
  assert.deepEqual(exportDeals(deals, demoClient).map(deal => deal.id), ['wedding', 'photo', 'host']);
  assert.equal(exportDeals(deals, demoClient)[0].revisionDraft, undefined);
  assert.equal(exportDeals(deals, demoExecutor)[0].revisionDraft.reason, 'Черновик исполнителя');
  assert.deepEqual(exportDeals(deals, DEMO_OPERATOR), []);
  assert.equal(canAccessDeal(deals[1], demoClient), false);
});

test('only the opposite participant can review a submitted stage', () => {
  const deal = initialData().deals[0];
  const stage = { ...deal.stages[2], status: 'review', owner: 'executor' };
  assert.equal(canReviewStage(deal, stage, demoClient), true);
  assert.equal(canReviewStage(deal, stage, demoExecutor), false);
  assert.equal(canReviewStage(deal, stage, { ...demoClient, id: 'another' }), false);
  assert.equal(canReviewStage(deal, stage, DEMO_OPERATOR), false);
});
