import test from 'node:test';
import assert from 'node:assert/strict';
import { initialData } from '../src/seed.js';
import { paidAmount, payoutAmount, outstandingAmount, commissionKopecks, depsReady, isAvailable, settleDeal } from '../src/model.js';
import { reserveStage,releaseStage,payStage,settleReservedStage,openDispute,replyDispute,closeDispute,reservedAmount,frozenAmount,paymentStatus } from '../src/protection.js';
const sample=()=>{const d=structuredClone(initialData().deals[0]);d.stages.find(s=>s.id==='w-pay').paid=false;return d};
const reason={reason:'Нарушен срок',comment:'Просим согласовать новый срок',files:[{id:'proof',name:'Условия.pdf'}]};
test('reserve is not income and before-work funding opens parallel branches',()=>{let d=reserveStage(sample(),'w-pay');assert.equal(paidAmount(d),0);assert.equal(reservedAmount(d),18000);assert.ok(depsReady(d,d.stages.find(s=>s.id==='w-concept')));assert.throws(()=>reserveStage(d,'w-pay'));d=releaseStage(d,'w-pay');assert.equal(paidAmount(d),18000);assert.equal(reservedAmount(d),0)});
test('dispute freezes reserved funds and blocks release and downstream stages',()=>{let d=reserveStage(sample(),'w-pay');d=openDispute(d,'w-pay',reason);assert.equal(frozenAmount(d),18000);assert.equal(paidAmount(d),0);assert.equal(isAvailable(d,d.stages.find(s=>s.id==='w-pay')),false);assert.equal(depsReady(d,d.stages.find(s=>s.id==='w-concept')),false);assert.throws(()=>releaseStage(d,'w-pay'));assert.throws(()=>reserveStage(d,'w-pay'));assert.equal(d.stages.find(s=>s.id==='w-pay').dispute.files[0].id,'proof')});
test('executor reply does not close dispute; client withdrawal restores release',()=>{let d=openDispute(reserveStage(sample(),'w-pay'),'w-pay',reason);d=replyDispute(d,'w-pay','Предлагаю следующий вторник');assert.equal(frozenAmount(d),18000);d=closeDispute(d,'w-pay');assert.equal(frozenAmount(d),0);d=releaseStage(d,'w-pay');assert.equal(paidAmount(d),18000)});
test('rework preserves reserve and requires fresh acceptance before release',()=>{let d=sample();d.stages.forEach(s=>{if(['w-pay','w-concept','w-refs','w-plan'].includes(s.id)){s.status='accepted';s.paid=true}});d=reserveStage(d,'w-install');d=openDispute(d,'w-install',reason);d=closeDispute(d,'w-install',true);assert.equal(d.stages.find(s=>s.id==='w-install').status,'pending');assert.equal(reservedAmount(d),24000);assert.throws(()=>releaseStage(d,'w-install'));assert.equal(settleDeal(d).status,'active')});
test('completed payment cannot be disputed or reserved again; blank reason is rejected',()=>{const d=initialData().deals[0];assert.throws(()=>openDispute(d,'w-pay',reason));assert.throws(()=>reserveStage(d,'w-pay'));assert.throws(()=>openDispute(sample(),'w-pay',{reason:'',comment:''}))});

test("rework clears an old acceptance date so dependent deadlines are recalculated",()=>{let d=sample();const s=d.stages.find(s=>s.id==="w-pay");s.status="accepted";s.completedDate="2026-10-10";d=openDispute(d,"w-pay",reason);d=closeDispute(d,"w-pay",true);assert.equal(d.stages.find(s=>s.id==="w-pay").completedDate,undefined)});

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
