import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { initialData } from '../src/seed.js';

const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROMIUM_EXECUTABLE_PATH });
const base = process.env.APP_BASE_URL || 'http://127.0.0.1:5178';
const key = 'vtb-smart-deal:prototype:v1';
const checks = [];
let page;

async function checkResolution(kind, payout, refund) {
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(`${message.text()} ${message.location().url}`.trim()); });
  page.on('response', response => {
    if (response.status() >= 400 && new URL(response.url()).origin === new URL(base).origin) errors.push(`${response.status()} ${response.url()}`);
  });
  const seed = initialData();
  seed.deals[0].stages.find(stage => stage.id === 'w-pay').paid = false;
  await page.addInitScript(({ storageKey, fixture }) => {
    if (!localStorage.getItem(storageKey)) localStorage.setItem(storageKey, JSON.stringify(fixture));
  }, { storageKey: key, fixture: seed });

  const openStage = role => page.goto(`${base}/?role=${role}#/deal/wedding/w-pay`);
  const dialog = () => page.getByRole('dialog').last();
  const panel = () => page.getByRole('region', { name: 'Обращение по этапу' });
  await openStage('client');
  await dialog().getByRole('button', { name: /^Оплатить/ }).click();
  await dialog().getByRole('checkbox', { name: 'Зарезервировать до выполнения условия' }).check();
  await dialog().getByRole('button', { name: 'Подтвердить оплату' }).click();
  await dialog().getByText('Готов к выплате', { exact: true }).waitFor();
  await openStage('executor');
  await dialog().getByRole('button', { name: 'Открыть спор', exact: true }).click();
  await dialog().getByLabel('Описание ситуации').fill('Нужна сверка по этапу');
  await dialog().getByLabel('Требование или вариант урегулирования').fill('Уточнить сумму выплаты');
  await dialog().getByRole('button', { name: 'Отправить спор' }).click();
  await panel().getByText('Ожидает ответа второй стороны').waitFor();
  await openStage('client');
  await panel().getByText('Резерв сохранён, выплата приостановлена').waitFor();
  assert.equal(await dialog().getByRole('button', { name: /^Разрешить выплату/ }).count(), 0);
  await panel().getByLabel('Ответ по спору').fill('Прикладываю демоматериал');
  await panel().locator('input[type=file]').setInputFiles({ name: 'Смета.txt', mimeType: 'text/plain', buffer: Buffer.from('demo') });
  await panel().getByText('Смета.txt', { exact: true }).waitFor();
  await panel().getByRole('button', { name: 'Отправить ответ' }).click();
  await panel().getByText('На рассмотрении', { exact: true }).waitFor();
  await page.goto(`${base}/?role=client#/support`);
  await page.getByText('Очередь доступна оператору поддержки').waitFor();
  await page.getByRole('button', { name: 'Оператор', exact: true }).click();
  await page.getByRole('button', { name: /Предоплата/ }).click();
  await page.getByText('Смета.txt', { exact: true }).waitFor();
  await page.getByRole('button', { name: 'Взять в работу' }).click();
  await page.getByRole('button', { name: 'Передать эксперту' }).click();
  await page.getByLabel('Причина передачи эксперту').fill('Проверка объёма работ');
  await page.getByRole('button', { name: 'Подтвердить передачу' }).click();
  await page.getByRole('button', { name: 'Зафиксировать решение' }).click();
  await page.getByLabel('Вариант решения').selectOption(kind);
  await page.getByLabel('Обоснование решения').fill('Демонстрационное решение по материалам сторон');
  if (kind === 'split') {
    await page.getByLabel('Сумма выплаты, ₽').fill('18001');
    await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
    await page.getByRole('alert').filter({ hasText: /меньше резерва/ }).waitFor();
    await page.getByLabel('Сумма выплаты, ₽').fill(String(payout / 100));
  }
  await page.getByRole('button', { name: 'Продолжить', exact: true }).click();
  await page.getByRole('dialog', { name: 'Подтверждение демонстрационного расчёта' }).getByRole('button', { name: 'Подтвердить расчёт' }).click();
  await page.getByRole('button', { name: 'Закрыть обращение' }).click();
  await page.getByText('Закрыт', { exact: true }).waitFor();
  await page.reload();
  await page.getByText('Закрыт', { exact: true }).waitFor();
  const deal = await page.evaluate(key => JSON.parse(localStorage.getItem(key)).deals[0], key);
  const stage = deal.stages.find(item => item.id === 'w-pay');
  assert.equal(stage.payoutKopecks, payout);
  assert.equal(stage.refundedKopecks, refund);
  assert.equal(deal.events.filter(event => event.type === 'payment_refunded').length, 1);
  assert.ok(deal.events.some(event => event.type === 'dispute_closed' && event.role === 'operator'));
  assert.deepEqual(errors, []);
  await page.close();
  checks.push(`Reserve, dispute, evidence, expert and confirmed ${kind} followed by persistence`);
}

try {
  await checkResolution('split', 600_000, 1_200_000);
  await checkResolution('refund', 0, 1_800_000);
  writeFileSync('artifacts/support-check.json', JSON.stringify({ passed: true, checks }, null, 2));
  console.log(JSON.stringify({ passed: true, checks }, null, 2));
} catch (error) {
  await page?.screenshot({ path: 'artifacts/support-failure.png' });
  writeFileSync('artifacts/support-check.json', JSON.stringify({ passed: false, checks, error: error.message }, null, 2));
  console.error(error);
  process.exitCode = 1;
} finally {
  await browser.close();
}
