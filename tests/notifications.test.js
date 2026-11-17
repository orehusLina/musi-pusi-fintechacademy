import test from 'node:test';
import assert from 'node:assert/strict';
import { demoClient, demoExecutor } from '../src/access.js';
import { appendDealEvent } from '../src/journal.js';
import { markNotificationsRead, notificationItems, readNotificationIds } from '../src/notifications.js';
import { reserveStage } from '../src/protection.js';
import { initialData } from '../src/seed.js';

test('invitations and reminders are scoped to the recipient and keep stable links', () => {
  const db = initialData();
  let deal = { ...db.deals[0], status: 'sent', briefValues: {}, briefSnapshot: db.briefs[0] };
  deal = appendDealEvent(deal, demoExecutor, 'Приглашение', { type: 'client_invited', audience: 'client', recipientId: demoClient.id });
  const clientItems = notificationItems([deal], demoClient, db.briefs, '2026-11-17');
  assert.ok(clientItems.some(event => event.type === 'client_invited'));
  assert.ok(clientItems.some(event => event.type === 'brief_required' && event.deal.id === deal.id));
  assert.equal(notificationItems([deal], demoExecutor, db.briefs, '2026-11-17').some(event => event.type === 'client_invited'), false);
  assert.deepEqual(notificationItems([deal], { ...demoClient, id: 'another' }), []);
  const later = notificationItems([deal], demoClient, db.briefs, '2026-11-18');
  assert.equal(clientItems.find(item => item.type === 'brief_required').id, later.find(item => item.type === 'brief_required').id);
});

test('read history is isolated by profile and preserves the default legacy history', () => {
  const alternate = { ...demoClient, id: 'another' };
  const db = { readEvents: { client: ['old'] } };
  const next = markNotificationsRead(db, alternate, ['new', 'new']);
  assert.deepEqual(readNotificationIds(next, alternate), ['new']);
  assert.deepEqual(readNotificationIds(next, demoClient), ['old']);
});

test('an upcoming stage and its reservation remind the appropriate participants', () => {
  const deal = initialData().deals[0];
  for (const stage of deal.stages.slice(0, 5)) stage.status = 'accepted';
  const stage = deal.stages.find(item => item.id === 'w-install');
  stage.deadline = { mode: 'date', date: '2026-11-18' };
  const day = '2026-11-17';
  assert.ok(notificationItems([deal], demoExecutor, [], day).some(item => item.type === 'stage_due' && item.stageId === stage.id));
  assert.ok(notificationItems([deal], demoClient, [], day).some(item => item.type === 'reservation_required' && item.stageId === stage.id));
  const reserved = reserveStage(deal, stage.id);
  assert.equal(notificationItems([reserved], demoClient, [], day).some(item => item.type === 'reservation_required' && item.stageId === stage.id), false);
});
