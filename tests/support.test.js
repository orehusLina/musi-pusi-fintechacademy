import test from 'node:test';
import assert from 'node:assert/strict';
import { initialData } from '../src/seed.js';
import { openDispute, replyDispute } from '../src/disputes.js';
import { frozenAmount, reserveStage } from '../src/protection.js';
import { visibleDeals } from '../src/model.js';
import {
  DEMO_OPERATOR, closeSupportCase, decideSupportCase, previewSupportDecision,
  requestSupportMaterials, sendSupportCaseToExpert, supportCases, takeSupportCase,
} from '../src/support.js';

const client = { role: 'client', id: 'anna' };
const executor = { role: 'executor', id: 'elena' };
const stageId = 'w-pay';
const request = { reason: 'Нарушен срок', comment: 'Нужна сверка', demand: 'Возврат части аванса' };
const findStage = deal => deal.stages.find(stage => stage.id === stageId);

function heldDispute() {
  const deal = initialData().deals[0];
  findStage(deal).paid = false;
  return openDispute(reserveStage(deal, stageId), stageId, client, request);
}

test('support exposes only disputes and rejects actions from the wrong role or case', () => {
  const db = initialData();
  const dispute = heldDispute();
  const queue = supportCases([dispute, ...db.deals.slice(1)], DEMO_OPERATOR);
  assert.equal(queue.length, 1);
  assert.equal(queue[0].amount, 1_800_000);
  assert.deepEqual(visibleDeals(db.deals, 'operator'), []);
  assert.throws(() => supportCases(db.deals, client), /оператору/);
  assert.throws(() => takeSupportCase(dispute, stageId, queue[0].id, client), /оператору/);
  assert.throws(() => takeSupportCase(dispute, stageId, 'another-case', DEMO_OPERATOR), /недоступно/);
});

test('operator confirms an exact split after a response and closes the case once', () => {
  const deal = heldDispute();
  const caseId = findStage(deal).dispute.id;
  const args = [stageId, caseId, DEMO_OPERATOR];
  const input = { kind: 'split', amount: 600_000, comment: 'Часть работ подтверждена' };
  const assigned = takeSupportCase(deal, ...args);
  assert.throws(() => takeSupportCase(assigned, ...args), /назначено/);
  assert.throws(() => previewSupportDecision(assigned, ...args, input), /пока недоступно/);
  const replied = replyDispute(assigned, stageId, executor, { comment: 'Прикладываю смету' });
  const requested = requestSupportMaterials(replied, ...args, { target: 'client', comment: 'Смета заказчика' });
  const provided = replyDispute(requested, stageId, client, { files: [{ id: 'file' }] });
  const expert = sendSupportCaseToExpert(provided, ...args, 'Нужна проверка стоимости');
  assert.equal(frozenAmount(expert), 18000);
  const preview = previewSupportDecision(expert, ...args, input);
  assert.equal(preview.refund, 1_200_000);
  assert.throws(() => decideSupportCase(expert, ...args, { ...preview, refund: 1_200_001 }), /Суммы изменились/);
  const resolved = decideSupportCase(expert, ...args, preview);
  assert.equal(findStage(resolved).payoutKopecks, 600_000);
  assert.equal(findStage(resolved).dispute.decision.acceptedById, DEMO_OPERATOR.id);
  assert.throws(() => decideSupportCase(resolved, ...args, preview), /недоступно/);
  const closed = closeSupportCase(resolved, ...args);
  assert.equal(findStage(closed).dispute.status, 'closed');
  assert.equal(supportCases([closed], DEMO_OPERATOR)[0].amount, 1_800_000);
});

test('a case after payment is high priority and can be reviewed without moving funds', () => {
  const deal = openDispute(initialData().deals[0], stageId, client, request);
  const args = [stageId, findStage(deal).dispute.id, DEMO_OPERATOR];
  const assigned = takeSupportCase(deal, ...args);
  const expert = sendSupportCaseToExpert(assigned, ...args, 'Проверка выплаченной суммы');
  const replied = replyDispute(expert, stageId, executor, { comment: 'Выплата получена' });
  assert.equal(supportCases([replied], DEMO_OPERATOR)[0].priority, 'high');
  assert.throws(() => previewSupportDecision(replied, ...args, { kind: 'refund', comment: 'Вернуть' }), /недоступно/);
  const preview = previewSupportDecision(replied, ...args, { kind: 'reviewed', comment: 'Проверено' });
  const resolved = decideSupportCase(replied, ...args, preview);
  assert.equal(findStage(resolved).paid, true);
  assert.equal(findStage(resolved).dispute.resolution, 'reviewed');
});
