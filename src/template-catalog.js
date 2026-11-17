import { blankField, blankStage, shiftDays } from './model.js';

export const dealTemplates = [
  { id: 'wedding', name: 'Свадебный декоратор', briefId: 'decor', description: 'Вводные, аванс, концепция, монтаж и финальный расчёт' },
  { id: 'design', name: 'Дизайнер', briefId: 'design-brief', description: 'Бриф, концепция, правки, передача файлов и оплата', price: 45000, days: 14 },
  { id: 'it', name: 'IT-исполнитель', briefId: 'it-brief', description: 'Требования, аванс, разработка, тестирование и приёмка', price: 90000, days: 24 },
  { id: 'repair', name: 'Ремонт или изготовление мебели', briefId: 'repair-brief', description: 'Объём работ, смета, закупка, приёмка и расчёт', price: 120000, days: 28 },
];

const fields = {
  design: [['Что нужно разработать', 'textarea'], ['Примеры и материалы', 'file', false]],
  it: [['Требования и критерии готовности', 'textarea'], ['Ссылка на материалы', 'link', false]],
  repair: [['Объём работ и размеры', 'textarea'], ['Фотографии объекта', 'photo', false]],
};

function formField(id, label, type, role, required = true) {
  return { ...blankField(role), id, label, type, required };
}

export function withCatalogBriefs(db) {
  const missing = dealTemplates.filter(template => fields[template.id] && !db.briefs.some(brief => brief.id === template.briefId));
  if (!missing.length) return db;
  const additions = missing.map(template => ({
    id: template.briefId, name: `Бриф · ${template.name}`, description: template.description,
    fields: [formField(`${template.briefId}-client`, 'Имя заказчика', 'text', 'client'), ...fields[template.id].map(([label, type, required], index) =>
      formField(`${template.briefId}-${index}`, label, type, 'client', required))],
  }));
  return { ...db, briefs: [...db.briefs, ...additions] };
}

const percent = (value, trigger) => ({ mode: 'percent', value, trigger });

const steps = {
  design: [
    { id: 'brief', name: 'Бриф и исходные материалы', type: 'materials', owner: 'client', field: ['Подтверждение брифа', 'textarea'], day: 1 },
    { id: 'concept', name: 'Концепция', field: ['Ссылка на концепцию', 'link'], day: 4 },
    { id: 'approval', name: 'Согласование концепции', type: 'approval', field: ['Согласованная концепция', 'link'], day: 6 },
    { id: 'changes', name: 'Правки', field: ['Обновлённый макет', 'link'], day: 9 },
    { id: 'delivery', name: 'Передача финальных материалов', field: ['Финальные файлы', 'file'], day: 12 },
    { id: 'payment', name: 'Оплата', type: 'payment', owner: 'client', payment: percent(100, 'before'), day: 14 },
  ],
  it: [
    { id: 'requirements', name: 'Согласование требований', type: 'approval', owner: 'client', field: ['Критерии приёмки', 'textarea'], day: 2 },
    { id: 'advance', name: 'Аванс', type: 'payment', owner: 'client', payment: percent(30, 'before'), day: 3 },
    { id: 'development', name: 'Разработка', field: ['Ссылка на тестовую версию', 'link'], day: 15 },
    { id: 'testing', name: 'Тестирование', field: ['Отчёт о тестировании', 'file'], day: 19 },
    { id: 'acceptance', name: 'Приёмка', type: 'approval', field: ['Версия для приёмки', 'link'], day: 22 },
    { id: 'payment', name: 'Финальный расчёт', type: 'payment', owner: 'client', payment: percent(70, 'before'), day: 24 },
  ],
  repair: [
    { id: 'scope', name: 'Согласование объёма работ', type: 'materials', owner: 'client', field: ['Размеры и требования', 'textarea'], day: 2 },
    { id: 'estimate', name: 'Смета', type: 'approval', field: ['Согласованная смета', 'file'], day: 4 },
    { id: 'materials', name: 'Закупка материалов', field: ['Чеки или накладные', 'file'], payment: percent(30, 'before'), day: 9 },
    { id: 'inspection', name: 'Промежуточная приёмка', type: 'approval', field: ['Фото промежуточных работ', 'photo'], day: 17 },
    { id: 'completion', name: 'Завершение работ', field: ['Фото результата', 'photo'], day: 25 },
    { id: 'payment', name: 'Финальный расчёт', type: 'payment', owner: 'client', payment: percent(70, 'before'), day: 28 },
  ],
};

export function catalogTemplate(template, startDate) {
  const definitions = steps[template.id];
  if (!definitions) return null;
  const stageId = id => `${template.id}-${id}`;
  return {
    group: '', category: template.name, price: template.price, startDate, endDate: shiftDays(startDate, template.days),
    briefId: template.briefId,
    stages: definitions.map((definition, index) => {
      const stage = blankStage();
      const id = stageId(definition.id);
      const owner = definition.owner || stage.owner;
      return {
        ...stage, id, name: definition.name, type: definition.type || stage.type, owner,
        fields: definition.field ? [formField(`${id}-material`, ...definition.field, owner)] : [],
        deps: index ? [stageId(definitions[index - 1].id)] : [],
        deadline: { ...stage.deadline, mode: 'date', date: shiftDays(startDate, definition.day) },
        payment: definition.payment || stage.payment,
      };
    }),
  };
}
