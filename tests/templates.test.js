import test from 'node:test';
import assert from 'node:assert/strict';
import { paymentKopecks, validateDeal } from '../src/model.js';
import { initialData } from '../src/seed.js';
import { dealTemplates, withCatalogBriefs } from '../src/template-catalog.js';
import { draftForCatalog } from '../src/templates.js';

test('all four presets generate independent valid drafts with a matching brief and payment plan', () => {
  const db = initialData();
  for (const template of dealTemplates) {
    const draft = draftForCatalog(db, template.id, null, '2026-11-17');
    assert.equal(draft.templateId, template.id);
    assert.ok(db.briefs.some(brief => brief.id === draft.briefId && brief.id === template.briefId));
    assert.deepEqual(validateDeal(draft, { dateFloor: null }), []);
    assert.equal(draft.stages.reduce((total, stage) => total + paymentKopecks(draft, stage), 0), draft.price * 100);
    assert.ok(draft.stages.every(stage => stage.status === 'pending' && !stage.funds && !stage.dispute));
    draft.stages[0].name = 'Изменённый этап';
    assert.notEqual(draftForCatalog(db, template.id).stages[0].name, draft.stages[0].name);
  }
});

test('a built-in brief selects the matching preset and new briefs preserve edited content', () => {
  const db = initialData();
  const brief = { ...db.briefs.find(item => item.id === 'design-brief'), name: 'Мой бриф по дизайну' };
  const old = { ...db, briefs: [db.briefs[0], brief] };
  const upgraded = withCatalogBriefs(old);
  assert.equal(upgraded.briefs.length, 4);
  assert.equal(upgraded.briefs.find(item => item.id === brief.id).name, brief.name);
  assert.equal(withCatalogBriefs(upgraded), upgraded);
  const submission = { client: 'Демо-заказчик А', briefId: brief.id, briefSnapshot: brief, values: { sample: 'Макет' } };
  const draft = draftForCatalog(upgraded, undefined, submission);
  assert.equal(draft.templateId, 'design');
  assert.deepEqual(draft.briefValues, submission.values);
});
