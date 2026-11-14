import {refreshSampleIdentity} from './deal-names.js';
import {normalizeDealEvent} from './journal.js';

export function migrateDemoIdentity(value) {
  if (!Array.isArray(value?.deals)) return value;
  const seedFiles = new Map([["Зал – демо.jpg", "Зал.jpg"], ["Терраса – демо.jpg", "Терраса.jpg"], ["Вход – демо.jpg", "Вход.jpg"]]);
  return {...value, deals: value.deals.map(saved => {
    const deal = refreshSampleIdentity(saved);
    return {
      ...deal,
      events: deal.events?.map(event => normalizeDealEvent(deal, {...event, text: event.text
        .replace(/^\S+ согласовала условия сделки$/, "Заказчик согласовал условия сделки")
        .replace(/^Демо-оплата /, "Оплата ").replace(/^Демо-выплата /, "Выплата ").replace(/ · демо$/, "")
        .replace(/^Исполнитель предложил версию \d+: /, "Исполнитель предложил изменения: ")
        .replace(/^Клиент согласовал версию \d+/, "Клиент согласовал изменения условий")
        .replace(/^Клиент отклонил версию \d+/, "Клиент отклонил изменения условий")
        .replace(/^Исполнитель отозвал предложение версии \d+/, "Исполнитель отозвал предложение изменений")})),
      stages: deal.stages.map(stage => ({...stage, values: Object.fromEntries(Object.entries(stage.values || {}).map(([key, field]) => [key,
        Array.isArray(field) ? field.map(file => file && typeof file === "object" && !file.id && seedFiles.has(file.name) ? {...file, name: seedFiles.get(file.name)} : file) : field
      ]))})),
    };
  })};
}
