import test from 'node:test';
import assert from 'node:assert/strict';
import { initialData } from '../src/seed.js';
import { paidAmount, payoutAmount, outstandingAmount, commissionKopecks, depsReady, isAvailable, settleDeal } from '../src/model.js';
import { reserveStage,releaseStage,payStage,settleReservedStage,reservedAmount,frozenAmount,paymentStatus } from '../src/protection.js';
import { answerDisputeResolution, closeDispute, escalateDispute, openDispute, proposeDisputeResolution, replyDispute, requestDisputeMaterials } from '../src/disputes.js';
const sample=()=>{const d=structuredClone(initialData().deals[0]);d.stages.find(s=>s.id==='w-pay').paid=false;return d};
const client = { role: 'client', id: 'anna' };
const executor = { role: 'executor', id: 'elena' };
const reason = { reason: 'Нарушен срок', comment: 'Просим согласовать новый срок', demand: 'Доработка', files: [{ id: 'proof', name: 'Условия.pdf' }] };
const stageOf = (deal, id) => deal.stages.find(stage => stage.id === id);

test('reserve is not income and before-work funding opens parallel branches',()=>{let d=reserveStage(sample(),'w-pay');assert.equal(paidAmount(d),0);assert.equal(reservedAmount(d),18000);assert.ok(depsReady(d,d.stages.find(s=>s.id==='w-concept')));assert.throws(()=>reserveStage(d,'w-pay'));d=releaseStage(d,'w-pay');assert.equal(paidAmount(d),18000);assert.equal(reservedAmount(d),0)});

test('dispute blocks release and the dependent stages until the initiator withdraws it', () => {
  const reserved = reserveStage(sample(), 'w-pay');
  const opened = openDispute(reserved, 'w-pay', client, reason);
  const dispute = stageOf(opened, 'w-pay').dispute;
  assert.equal(dispute.status, 'awaiting_response');
  assert.equal(Date.parse(dispute.respondBy) - Date.parse(dispute.opened), 48 * 60 * 60 * 1000);
  assert.equal(dispute.files[0].id, 'proof');
  assert.equal(frozenAmount(opened), 18000);
  assert.equal(paidAmount(opened), 0);
  assert.equal(isAvailable(opened, stageOf(opened, 'w-pay')), false);
  assert.equal(depsReady(opened, stageOf(opened, 'w-concept')), false);
  assert.throws(() => releaseStage(opened, 'w-pay'));
  assert.throws(() => reserveStage(opened, 'w-pay'));
  assert.throws(() => closeDispute(opened, 'w-pay', executor));
  const replied = replyDispute(opened, 'w-pay', executor, { comment: 'Предлагаю следующий вторник' });
  assert.equal(stageOf(replied, 'w-pay').dispute.status, 'review');
  assert.equal(frozenAmount(replied), 18000);
  const closed = closeDispute(replied, 'w-pay', client);
  assert.equal(frozenAmount(closed), 0);
  assert.equal(paidAmount(releaseStage(closed, 'w-pay')), 18000);
});

test('rework clears acceptance while preserving the reserve', () => {
  const deal = initialData().deals[0];
  for (const stage of deal.stages.slice(0, 5)) stage.status = 'accepted';
  const id = 'w-install';
  const reserved = reserveStage(deal, id);
  Object.assign(stageOf(reserved, id), { status: 'accepted', completedDate: '2026-10-10' });
  const opened = openDispute(reserved, id, executor, reason);
  assert.throws(() => replyDispute(opened, id, executor, { comment: 'Повтор' }));
  const replied = replyDispute(opened, id, client, { comment: 'Готов обсудить доработку' });
  const proposed = proposeDisputeResolution(replied, id, executor, { kind: 'rework', comment: 'Добавить материалы' });
  const accepted = answerDisputeResolution(proposed, id, client, stageOf(proposed, id).dispute.proposal.id, true);
  assert.equal(stageOf(accepted, id).status, 'pending');
  assert.equal(stageOf(accepted, id).completedDate, undefined);
  assert.equal(stageOf(accepted, id).note, 'Добавить материалы');
  assert.equal(reservedAmount(accepted), 24000);
  assert.throws(() => releaseStage(accepted, id));
  assert.equal(settleDeal(accepted).status, 'active');
});

test('a post-payment dispute preserves the completed payment and can be escalated', () => {
  const deal = initialData().deals[0];
  assert.throws(() => reserveStage(deal, 'w-pay'));
  assert.throws(() => openDispute(deal, 'w-pay', { ...client, id: 'stranger' }, reason));
  assert.throws(() => openDispute(deal, 'w-pay', executor, { ...reason, demand: '' }));
  const opened = openDispute(deal, 'w-pay', executor, reason);
  assert.equal(stageOf(opened, 'w-pay').dispute.afterPayment, true);
  assert.equal(paidAmount(opened), 18000);
  assert.ok(depsReady(opened, stageOf(opened, 'w-concept')));
  const escalated = escalateDispute(opened, 'w-pay', client);
  assert.equal(stageOf(escalated, 'w-pay').dispute.status, 'expert');
  assert.equal(paidAmount(escalated), 18000);
});

test('additional evidence and a split require the other party and use exactly the reserve', () => {
  const opened = openDispute(reserveStage(sample(), 'w-pay'), 'w-pay', executor, reason);
  const replied = replyDispute(opened, 'w-pay', client, { comment: 'Согласуем сумму' });
  const requested = requestDisputeMaterials(replied, 'w-pay', client, 'Смета');
  assert.equal(stageOf(requested, 'w-pay').dispute.status, 'awaiting_materials');
  assert.throws(() => replyDispute(requested, 'w-pay', client, { comment: 'Не тот участник' }));
  const evidence = replyDispute(requested, 'w-pay', executor, { files: [{ id: 'budget', name: 'Смета.pdf' }] });
  const offer = { kind: 'split', amount: 600_000, comment: 'Согласовали частичную выплату' };
  assert.throws(() => proposeDisputeResolution(evidence, 'w-pay', executor, { ...offer, amount: 1_800_001 }));
  const proposed = proposeDisputeResolution(evidence, 'w-pay', executor, offer);
  const proposalId = stageOf(proposed, 'w-pay').dispute.proposal.id;
  assert.equal(frozenAmount(proposed), 18000);
  assert.throws(() => answerDisputeResolution(proposed, 'w-pay', executor, proposalId, true));
  const resolved = answerDisputeResolution(proposed, 'w-pay', client, proposalId, true);
  const stage = stageOf(resolved, 'w-pay');
  assert.equal(stage.dispute.status, 'resolved');
  assert.equal(stage.dispute.responses[1].files[0].id, 'budget');
  assert.equal(stage.payoutKopecks, 600_000);
  assert.equal(stage.refundedKopecks, 1_200_000);
  assert.equal(frozenAmount(resolved), 0);
  assert.throws(() => answerDisputeResolution(resolved, 'w-pay', client, proposalId, true));
  const closed = closeDispute(resolved, 'w-pay', client);
  assert.equal(stageOf(closed, 'w-pay').dispute.status, 'closed');
});

test('an advance deducts the commission once and cannot be paid again', () => {
  const deal = payStage(sample(), 'w-pay');
  assert.equal(paidAmount(deal), 18000);
  assert.equal(payoutAmount(deal), 17820);
  assert.equal(reservedAmount(deal), 0);
  assert.equal(commissionKopecks(1250), 13);
  assert.throws(() => payStage(deal, 'w-pay'));
  assert.throws(() => releaseStage(sample(), 'w-pay'));
});

test('a release requires the agreed condition and the recorded reserve', () => {
  const deal = sample();
  for (const stage of deal.stages.slice(0, 5)) {
    stage.status = 'accepted';
    stage.paid = true;
  }
  const reserved = reserveStage(deal, 'w-install');
  const stage = reserved.stages.find(item => item.id === 'w-install');
  assert.equal(stage.reservedKopecks, 2_400_000);
  assert.equal(paymentStatus(reserved, stage), 'Средства зарезервированы');
  assert.throws(() => releaseStage(reserved, stage.id));
  stage.status = 'review';
  assert.equal(paymentStatus(reserved, stage), 'Ожидает приёмки');
  stage.status = 'accepted';
  assert.throws(() => settleReservedStage(reserved, stage.id, 2_400_001));
  const changed = structuredClone(reserved);
  changed.stages.find(item => item.id === stage.id).payment.value = 25_000;
  assert.throws(() => releaseStage(changed, stage.id), /резерву/);
  const released = releaseStage(reserved, stage.id);
  assert.equal(paymentStatus(released, released.stages.find(item => item.id === stage.id)), 'Выплачен');
});

test('a full or partial refund closes the reserve and commission follows the actual payout', () => {
  const deal = reserveStage(sample(), 'w-pay');
  const split = settleReservedStage(deal, 'w-pay', 600_000);
  assert.equal(paidAmount(split), 6000);
  assert.equal(payoutAmount(split), 5940);
  assert.equal(split.stages.find(item => item.id === 'w-pay').refundedKopecks, 1_200_000);
  assert.equal(outstandingAmount(split), 42000);
  assert.throws(() => settleReservedStage(split, 'w-pay', 600_000));

  const refunded = settleReservedStage(deal, 'w-pay', 0);
  assert.equal(paidAmount(refunded), 0);
  assert.equal(reservedAmount(refunded), 0);
  assert.equal(paymentStatus(refunded, refunded.stages.find(item => item.id === 'w-pay')), 'Возвращён');
  assert.throws(() => reserveStage(refunded, 'w-pay'));
});
