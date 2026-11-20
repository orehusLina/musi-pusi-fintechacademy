import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Attachment, Badge, Button, Card, Empty, Input, Modal, SectionTitle, Select, TextArea } from './ui.jsx';
import { ContractTerms } from './RevisionReview.jsx';
import { commissionKopecks, deadline, deadlineText, kopecks, money } from './model.js';
import { dealTitle } from './deal-names.js';
import { disputeStatusLabels, hasDispute } from './dispute-state.js';
import { disputeInitiator, disputeResolutionLabels } from './disputes.js';
import { paymentStatus, reservedPaymentKopecks } from './protection.js';
import { termsOf } from './revisions.js';
import { caseJournal } from './journal.js';
import { JournalEntries } from './JournalEntries.jsx';
import {
  DEMO_OPERATOR, canDecideSupportCase, closeSupportCase, decideSupportCase, previewSupportDecision,
  requestSupportMaterials, sendSupportCaseToExpert, supportCases, supportResolutionChoices, takeSupportCase,
} from './support.js';

const priorityLabels = { high: 'Высокий', normal: 'Обычный' };
const partyLabels = { client: 'Заказчик', executor: 'Исполнитель' };
const revisionLabels = { accepted: 'Согласовано', declined: 'Отклонено', withdrawn: 'Отозвано' };

function dateLabel(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' });
}

function CaseSummary({ entry }) {
  const { deal, stage, dispute, deadline, priority, amount } = entry;
  return <>
    <div>
      <strong>{dealTitle(deal)}</strong>
      <small>№ {deal.id} · {stage.name}</small>
    </div>
    <div><strong>{money(amount / 100)}</strong><small>{dispute.reason}</small></div>
    <div><Badge tone={priority === 'high' ? 'orange' : 'neutral'}>{disputeStatusLabels[dispute.status]}</Badge><small>Приоритет — {priorityLabels[priority].toLowerCase()}</small></div>
    <div><small>Открыт {dateLabel(dispute.opened)} · до {dateLabel(deadline)}</small><small>{dispute.operatorName || 'Оператор не назначен'}</small></div>
  </>;
}

export function SupportDesk({ deals, path, navigate, updateDeal, event, notify }) {
  const [status, setStatus] = useState('');
  const [priority, setPriority] = useState('');
  const cases = supportCases(deals, DEMO_OPERATOR);
  if (path.length) {
    const entry = cases.find(item => item.deal.id === path[0] && item.stage.id === path[1] && item.id === path[2]);
    return entry ? <SupportCase key={path.join('/')} entry={entry} navigate={navigate} updateDeal={updateDeal} event={event} notify={notify} /> :
      <Empty title="Обращение недоступно"><Button onClick={() => navigate('support')}>К очереди</Button></Empty>;
  }
  const filtered = cases.filter(item => (!status || item.dispute.status === status) && (!priority || item.priority === priority));
  return <>
    <header className="page-heading"><div><h1>Очередь обращений</h1><p>Демонстрационный кабинет поддержки ВТБ</p></div></header>
    <Card>
      <div className="form-grid">
        <Select label="Статус" value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">Все статусы</option>
          {Object.entries(disputeStatusLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </Select>
        <Select label="Приоритет" value={priority} onChange={e => setPriority(e.target.value)}>
          <option value="">Все приоритеты</option>
          {Object.entries(priorityLabels).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </Select>
      </div>
      {filtered.length === 0 ? <Empty title="Нет обращений" description="Здесь появятся споры по этапам сделок" /> :
        <div className="support-queue">{filtered.map(entry => {
          const url = `support/${entry.deal.id}/${entry.stage.id}/${entry.id}`;
          return <button type="button" className="support-row" key={url} onClick={() => navigate(url)}>
            <CaseSummary entry={entry} /><ChevronRight size={18} aria-hidden="true" />
          </button>;
        })}</div>}
    </Card>
  </>;
}

function Evidence({ files }) {
  if (!files?.length) return null;
  return <div className="attachments">{files.map((file, index) => <Attachment key={file.id || index} file={file} />)}</div>;
}

function SettlementDetails({ decision }) {
  const fee = commissionKopecks(decision.payout);
  return <dl className="details-list compact">
    <div><dt>Выплата до комиссии</dt><dd>{money(decision.payout / 100)}</dd></div>
    <div><dt>Комиссия исполнителя (1%)</dt><dd>{money(fee / 100)}</dd></div>
    <div><dt>К перечислению исполнителю</dt><dd>{money((decision.payout - fee) / 100)}</dd></div>
    <div><dt>К возврату заказчику</dt><dd>{money(decision.refund / 100)}</dd></div>
    <div><dt>Итого из резерва</dt><dd>{money((decision.payout + decision.refund) / 100)}</dd></div>
  </dl>;
}

function SupportCase({ entry, navigate, updateDeal, event, notify }) {
  const { deal, stage, dispute, current, id } = entry;
  const [action, setAction] = useState('');
  const [comment, setComment] = useState('');
  const [target, setTarget] = useState('client');
  const [kind, setKind] = useState('');
  const [amount, setAmount] = useState('');
  const [confirm, setConfirm] = useState(null);
  const [error, setError] = useState('');
  const active = current && hasDispute(stage);
  const assigned = current && dispute.operatorId === DEMO_OPERATOR.id;
  const reserve = current ? reservedPaymentKopecks(deal, stage) : 0;
  const versions = deal.versions || [];
  const history = caseJournal(deal, stage.id, dispute.id);

  function start(next) {
    setAction(next);
    setError('');
    setComment('');
    setKind('');
    setAmount('');
  }

  function commit(apply, type, text, audience) {
    try {
      updateDeal(deal.id, latest => {
        const previous = latest.stages.find(item => item.id === stage.id);
        const changed = apply(latest, stage.id, id, DEMO_OPERATOR);
        const updated = changed.stages.find(item => item.id === stage.id);
        const metadata = { type, stageId: stage.id, disputeId: id, audience, fromStatus: previous.dispute.status, toStatus: updated.dispute.status };
        const decision = type === 'dispute_resolved' ? updated.dispute.decision : null;
        let result = changed;
        if (decision?.payout > 0) result = event(result, `Оператор подтвердил выплату ${money(decision.payout / 100)}`, { ...metadata, type: 'payment_completed', amountKopecks: decision.payout, dueDate: deadline(latest, previous) });
        if (decision?.refund > 0) result = event(result, `Оператор подтвердил возврат ${money(decision.refund / 100)}`, { ...metadata, type: 'payment_refunded', amountKopecks: decision.refund });
        return event(result, `${text} · ${stage.name}`, { ...metadata, resolution: decision?.kind });
      });
      setConfirm(null);
      start('');
      notify(text);
    } catch (failure) {
      setError(failure.message);
    }
  }

  function reviewDecision() {
    try {
      const decision = previewSupportDecision(deal, stage.id, id, DEMO_OPERATOR, { kind, amount: kopecks(amount), comment });
      setError('');
      if (decision.payout + decision.refund > 0) setConfirm(decision);
      else finishDecision(decision);
    } catch (failure) {
      setError(failure.message);
    }
  }

  function finishDecision(decision) {
    commit((...args) => decideSupportCase(...args, decision), 'dispute_resolved', 'Оператор зафиксировал решение');
  }

  return <>
    <button className="back-link" onClick={() => navigate('support')}><ChevronLeft size={16} />К очереди</button>
    <header className="page-heading"><div><h1>{dealTitle(deal)}</h1><p>Сделка № {deal.id} · {stage.name}</p></div></header>
    <div className="conditions-layout">
      <Card>
        <SectionTitle title="Карточка спора" />
        <div className="tag-row"><Badge>{disputeStatusLabels[dispute.status]}</Badge><Badge>{priorityLabels[entry.priority]} приоритет</Badge></div>
        <dl className="details-list">
          <div><dt>Открыт</dt><dd>{dateLabel(dispute.opened)}</dd></div>
          <div><dt>Срок рассмотрения</dt><dd>{dateLabel(entry.deadline)}</dd></div>
          <div><dt>Ответственный</dt><dd>{dispute.operatorName || 'Не назначен'}</dd></div>
          <div><dt>Сумма спорного платежа</dt><dd>{money(entry.amount / 100)}</dd></div>
          {current && <><div><dt>В резерве</dt><dd>{money(reserve / 100)}</dd></div>
            <div><dt>Статус расчёта</dt><dd>{stage.payment.mode === 'none' ? 'Без оплаты' : paymentStatus(deal, stage)}</dd></div>
            <div><dt>Срок выполнения этапа</dt><dd>{deadlineText(deal, stage)}</dd></div></>}
        </dl>
        <details className="support-details"><summary>Согласованные условия</summary><ContractTerms terms={versions.at(-1)?.terms || termsOf(deal)} /></details>
        <details className="support-details"><summary>История изменений условий</summary>
          {deal.pendingRevision && <p>Текущее предложение · {deal.pendingRevision.reason}</p>}
          {deal.revisionHistory?.map(item => <p key={item.id}>{revisionLabels[item.status]} · {dateLabel(item.resolvedAt)} · {item.reason}</p>)}
          {versions.length > 1 && versions.map(item => <details key={item.number}><summary>Версия {item.number} · {dateLabel(item.acceptedAt)}</summary><ContractTerms terms={item.terms} /></details>)}
          {versions.length < 2 && !deal.pendingRevision && !deal.revisionHistory?.length && <p className="muted">Условия не менялись</p>}
        </details>
        <details className="support-details" open><summary>История обращения</summary>
          {history.length ? <JournalEntries entries={history} /> : <p className="muted">Записей пока нет</p>}
        </details>
      </Card>
      <Card>
        <SectionTitle title="Позиции и материалы" />
        <h3>{partyLabels[disputeInitiator(dispute)]} · {dispute.reason}</h3>
        <p className="dispute-comment">{dispute.comment}</p>
        {dispute.demand && <p className="dispute-comment"><strong>Требование</strong> {dispute.demand}</p>}
        <Evidence files={dispute.files} />
        {dispute.reply && <p className="dispute-comment"><strong>Исполнитель</strong> {dispute.reply}</p>}
        {dispute.responses?.map((reply, index) => <div key={`${reply.at}/${index}`}>
          <p className="dispute-comment"><strong>{partyLabels[reply.role]}</strong> {reply.comment}</p><Evidence files={reply.files} />
        </div>)}
        {dispute.materialRequest && <p className="dispute-comment"><strong>Запрос материалов · {partyLabels[dispute.materialRequest.target]}</strong> {dispute.materialRequest.comment}</p>}
        {dispute.expertNote && <p className="dispute-comment"><strong>Передача эксперту</strong> {dispute.expertNote}</p>}
        {dispute.decision && <div className="support-details">
          <h3>{disputeResolutionLabels[dispute.decision.kind]}</h3><p className="dispute-comment">{dispute.decision.comment}</p>
          {dispute.decision.payout + dispute.decision.refund > 0 && <SettlementDetails decision={dispute.decision} />}
        </div>}
        {active && !dispute.operatorId && <Button onClick={() => commit(takeSupportCase, 'dispute_assigned', 'Оператор взял обращение в работу')}>Взять в работу</Button>}
        {active && assigned && <div className="support-details">
          <h3>Действия оператора</h3>
          <div className="button-row support-actions">
            {canDecideSupportCase(dispute) && dispute.status !== 'awaiting_materials' && <Button variant="secondary" onClick={() => start('materials')}>Запросить материалы</Button>}
            {dispute.status !== 'expert' && <Button variant="secondary" onClick={() => start('expert')}>Передать эксперту</Button>}
            {canDecideSupportCase(dispute) && <Button onClick={() => start('decision')}>Зафиксировать решение</Button>}
          </div>
          {action === 'materials' && <>
            <Select label="У кого запросить" value={target} onChange={e => setTarget(e.target.value)}>
              {Object.entries(partyLabels).map(([role, label]) => <option key={role} value={role}>{label}</option>)}
            </Select>
            <TextArea label="Какие материалы нужны" required value={comment} onChange={e => setComment(e.target.value)} />
            <Button onClick={() => commit((...args) => requestSupportMaterials(...args, { target, comment }), 'dispute_materials_requested', 'Оператор запросил материалы', target)}>Отправить запрос</Button>
          </>}
          {action === 'expert' && <>
            <TextArea label="Причина передачи эксперту" required value={comment} onChange={e => setComment(e.target.value)} />
            <Button onClick={() => commit((...args) => sendSupportCaseToExpert(...args, comment), 'dispute_escalated', 'Оператор передал обращение эксперту')}>Подтвердить передачу</Button>
          </>}
          {action === 'decision' && <>
            <Select label="Вариант решения" value={kind} onChange={e => setKind(e.target.value)}>
              <option value="">Выберите вариант</option>
              {supportResolutionChoices(deal, stage).map(item => <option key={item} value={item}>{disputeResolutionLabels[item]}</option>)}
            </Select>
            {kind === 'split' && <Input label="Сумма выплаты, ₽" type="number" step="0.01" min="0.01" max={(reserve - 1) / 100} value={amount} onChange={e => setAmount(e.target.value)} />}
            <TextArea label="Обоснование решения" required value={comment} onChange={e => setComment(e.target.value)} />
            <Button onClick={reviewDecision}>Продолжить</Button>
          </>}
        </div>}
        {assigned && dispute.status === 'resolved' && <Button onClick={() => commit(closeSupportCase, 'dispute_closed', 'Оператор закрыл обращение')}>Закрыть обращение</Button>}
        {error && !confirm && <p className="error-box" role="alert">{error}</p>}
      </Card>
    </div>
    {confirm && <Modal title="Подтверждение демонстрационного расчёта" onClose={() => setConfirm(null)}
      footer={<Button onClick={() => finishDecision(confirm)}>Подтвердить расчёт</Button>}>
      <p>{disputeResolutionLabels[confirm.kind]}</p>
      <SettlementDetails decision={confirm} />
      {error && <p className="error-box" role="alert">{error}</p>}
    </Modal>}
  </>;
}
