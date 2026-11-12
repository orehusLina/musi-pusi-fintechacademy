const sampleNames = new Map([
  ['wedding', ['Оформление свадьбы', 'Демо-заказчик А']],
  ['brand', ['Оформление витрины', 'Демо-заказчик Б']],
  ['salon', ['Декор открытия студии', 'Демо-заказчик В']],
  ['photo', ['Свадебная фотосъёмка', 'Демо-заказчик А']],
  ['host', ['Ведение свадьбы', 'Демо-заказчик А']],
]);
const sampleExecutors = { elena: 'Демо-исполнитель', alex: 'Демо-фотограф', dmitry: 'Демо-ведущий' };

export const dealTitle = deal => deal.displayName || deal.name;

// A working title is separate from the service terms accepted by the client.
export function renameDeal(deal, value, executorId) {
  if (deal.executorId !== executorId) throw new Error('Название может изменить только исполнитель сделки');
  const title = String(value || '').trim().replace(/\s+/g, ' ');
  if (!title) throw new Error('Введите название сделки');
  if (title.length > 120) throw new Error('Название должно быть не длиннее 120 символов');
  return {...deal, displayName: title};
}

export function refreshSampleIdentity(deal) {
  const sample = sampleNames.get(deal.id);
  if (!sample || deal.demoProfileVersion === 2) return deal;
  const [name, client] = sample;
  const seedTitle = deal.name === name || deal.name.startsWith(`${name} с `);
  if (!seedTitle) return deal;
  const briefValues = deal.briefValues?.['b-name'] === deal.client
    ? { ...deal.briefValues, 'b-name': client }
    : deal.briefValues;
  return {
    ...deal, name, client, briefValues, demoProfileVersion: 2,
    executor: sampleExecutors[deal.executorId] || deal.executor,
    group: deal.group?.startsWith('Свадьба ') ? 'Демо-свадьба' : deal.group,
  };
}
