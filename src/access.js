export const demoExecutor = { role: 'executor', id: 'elena', name: 'Демо-исполнитель' };
export const demoClient = { role: 'client', id: 'anna', name: 'Демо-заказчик А' };

export function canAccessDeal(deal, actor) {
  if (actor?.role === 'executor') return deal.executorId === actor.id;
  if (actor?.role === 'client') return deal.clientId === actor.id && deal.status !== 'draft';
  return false;
}

export const canReviewStage = (deal, stage, actor) => Boolean(stage && canAccessDeal(deal, actor) &&
  stage.status === 'review' && stage.owner !== actor.role);

export function exportDeals(deals, actor) {
  return deals.filter(deal => canAccessDeal(deal, actor)).map(deal => {
    if (actor.role === 'executor') return deal;
    const { revisionDraft, ...shared } = deal;
    return shared;
  });
}
