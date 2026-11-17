import test from 'node:test';
import assert from 'node:assert/strict';
import { autoAcceptanceDeadline, runDueAcceptances } from '../src/acceptance.js';
import { openDispute } from '../src/disputes.js';
import { reserveStage } from '../src/protection.js';
import { acceptInitialTerms } from '../src/revisions.js';
import { initialData } from '../src/seed.js';

const submittedAt = '2026-11-17T10:00:00Z';
const due = Date.parse('2026-11-20T10:00:00Z');
const id = 'w-install';
const stageOf = deal => deal.stages.find(stage => stage.id === id);

function submittedDeal(agreed) {
  const draft = initialData().deals[0];
  draft.status = 'sent';
  for (const stage of draft.stages.slice(0, 5)) stage.status = 'accepted';
  stageOf(draft).autoAccept = agreed;
  const deal = reserveStage(acceptInitialTerms(draft, draft.clientId), id);
  Object.assign(stageOf(deal), { autoAccept: true, status: 'review', submittedAt });
  return deal;
}

test('an agreed result is automatically accepted at 72 hours and releases its reserve once', () => {
  const deal = submittedDeal(true);
  const db = { deals: [deal] };
  assert.equal(autoAcceptanceDeadline(deal, stageOf(deal)), due);
  assert.equal(runDueAcceptances(db, due - 1), db);
  const updated = runDueAcceptances(db, due);
  const stage = stageOf(updated.deals[0]);
  assert.equal(stage.status, 'accepted');
  assert.equal(stage.payoutKopecks, 2_400_000);
  assert.deepEqual(updated.deals[0].events.slice(0, 2).map(event => [event.type, event.role]), [
    ['payment_completed', 'system'], ['stage_accepted', 'system'],
  ]);
  assert.equal(runDueAcceptances(updated, due + 1), updated);
});

test('a draft setting, an open dispute and a missing submission timestamp each block auto-acceptance', () => {
  const unagreed = { deals: [submittedDeal(false)] };
  assert.equal(runDueAcceptances(unagreed, due), unagreed);
  const deal = submittedDeal(true);
  const disputed = { deals: [openDispute(deal, id, { role: 'client', id: deal.clientId }, {
    reason: 'Качество', comment: 'Нужны правки', demand: 'Доработка',
  })] };
  assert.equal(runDueAcceptances(disputed, due), disputed);
  delete stageOf(deal).submittedAt;
  const legacy = { deals: [deal] };
  assert.equal(runDueAcceptances(legacy, due), legacy);
});
