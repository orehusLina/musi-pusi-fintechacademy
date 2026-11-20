import React, { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { Badge, Button, Input, Select, TextArea, DynamicField, Attachment } from './ui.jsx';
import { deadline, fullDate, isPaymentSettled, kopecks, money } from './model.js';
import { disputeStatusLabels, hasDispute } from './dispute-state.js';
import { reservedPaymentKopecks } from './protection.js';
import { caseJournal } from './journal.js';
import { JournalEntries } from './JournalEntries.jsx';
import {
  answerDisputeResolution, availableDisputeResolutions, canDiscussResolution, canReplyToDispute,
  closeDispute, disputeInitiator, disputeResolutionLabels, escalateDispute, openDispute, otherParty,
  proposeDisputeResolution, replyDispute, requestDisputeMaterials,
} from './disputes.js';

const reasons = ['Результат не соответствует условиям', 'Нарушен срок', 'Не удалось согласовать доработку'];
const partyLabels = { client: 'Заказчик', executor: 'Исполнитель' };

function disputeDate(value) {
  if (!value) return '';
  if (value.length === 10) return fullDate(value);
  return new Date(value).toLocaleString('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
}

function Evidence({ files }) {
  if (!files?.length) return null;
  return <div className="attachments">{files.map(file => <Attachment key={file.id || file.name} file={file} />)}</div>;
}

function Decision({ decision }) {
  return <>
    <p><strong>{disputeResolutionLabels[decision.kind]}</strong></p>
    <p className="dispute-comment">{decision.comment}</p>
    {decision.payout + decision.refund > 0 && <dl className="details-list compact">
      <div><dt>Сумма выплаты до комиссии</dt><dd>{money(decision.payout / 100)}</dd></div>
      <div><dt>Возврат заказчику</dt><dd>{money(decision.refund / 100)}</dd></div>
    </dl>}
  </>;
}

export function DisputePanel({ deal, stage, actor, opening, updateDeal, event, notify, onCancel }) {
  const [reason, setReason] = useState(reasons[0]);
  const [comment, setComment] = useState('');
  const [demand, setDemand] = useState('');
  const [files, setFiles] = useState([]);
  const [action, setAction] = useState('');
  const [kind, setKind] = useState('');
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const { role } = actor;
  const dispute = stage.dispute;
  const reserve = reservedPaymentKopecks(deal, stage);

  function act(transition, type, message) {
    try {
      updateDeal(deal.id, current => {
        const previous = current.stages.find(item => item.id === stage.id);
        const next = transition(current);
        const updated = next.stages.find(item => item.id === stage.id);
        const metadata = { stageId: stage.id, disputeId: updated.dispute.id || 'legacy', fromStatus: previous.dispute?.status, toStatus: updated.dispute.status };
        const decision = type === 'dispute_resolved' ? updated.dispute.decision : null;
        let logged = next;
        if (type === 'dispute_opened' && reservedPaymentKopecks(current, previous) > 0) {
          logged = event(logged, `Выплата приостановлена · ${updated.name}`, { ...metadata, type: 'payment_paused', amountKopecks: reservedPaymentKopecks(current, previous) });
        }
        if (decision?.payout > 0) {
          logged = event(logged, `Выплата ${money(decision.payout / 100)} по спору · ${updated.name}`, { ...metadata, type: 'payment_completed', amountKopecks: decision.payout, dueDate: deadline(current, previous) });
        }
        if (decision?.refund > 0) {
          logged = event(logged, `Возврат ${money(decision.refund / 100)} по спору · ${updated.name}`, { ...metadata, type: 'payment_refunded', amountKopecks: decision.refund });
        }
        return event(logged, `${message} · ${updated.name}`, { ...metadata, type, audience: otherParty(role), resolution: decision?.kind });
      });
      setComment('');
      setFiles([]);
      setAction('');
      setError('');
      notify(message);
      if (opening) onCancel();
    } catch (failure) {
      setError(failure.message);
    }
  }

  const errorMessage = error && <p role="alert" className="error-box">{error}</p>;
  const evidenceField = { id: 'dispute-evidence', label: 'Подтверждающие материалы', type: 'file', min: 1 };
  if (opening) return <section className="dispute-panel">
    <h3>Открыть спор</h3>
    <p>{isPaymentSettled(stage) ? 'Обращение по завершённому платежу рассматривается отдельно.' : 'Этап и выплата будут приостановлены до урегулирования.'}</p>
    <Select label="Причина спора" value={reason} onChange={e => setReason(e.target.value)}>
      {reasons.map(item => <option key={item}>{item}</option>)}
    </Select>
    <TextArea label="Описание ситуации" required maxLength={1000} value={comment} onChange={e => setComment(e.target.value)} />
    <TextArea label="Требование или вариант урегулирования" required maxLength={1000} value={demand} onChange={e => setDemand(e.target.value)} />
    <DynamicField field={evidenceField} value={files} onChange={setFiles} />
    {errorMessage}
    <div className="button-row">
      <Button onClick={() => act(d => openDispute(d, stage.id, actor, { reason, comment, demand, files }), 'dispute_opened', 'Спор открыт')}>Отправить спор</Button>
      <Button variant="ghost" onClick={onCancel}>Отмена</Button>
    </div>
  </section>;

  const active = hasDispute(stage);
  const canReply = canReplyToDispute(dispute, role);
  const canDiscuss = canDiscussResolution(dispute);
  const initiator = disputeInitiator(dispute);
  const proposal = dispute.proposal;
  const resolutions = availableDisputeResolutions(deal, stage);
  const history = caseJournal(deal, stage.id, dispute.id);
  return <section className="dispute-panel" aria-label="Обращение по этапу">
    <div className="tag-row"><Badge tone={active ? 'orange' : 'neutral'}>{disputeStatusLabels[dispute.status]}</Badge></div>
    {active && <div className="notice warning"><AlertCircle size={21} /><span>{
      dispute.afterPayment ? 'Завершённый расчёт рассматривается отдельно' : reserve > 0 ? 'Резерв сохранён, выплата приостановлена' : 'Оплата и приёмка приостановлены'
    }</span></div>}
    <h3>{dispute.reason}</h3>
    <p className="muted">{partyLabels[initiator]} открыл спор {disputeDate(dispute.opened)}</p>
    {dispute.operatorId && <p className="muted">Обращение в работе у оператора поддержки</p>}
    <p className="dispute-comment">{dispute.comment}</p>
    {dispute.demand && <p className="dispute-comment"><strong>Требование</strong> {dispute.demand}</p>}
    <Evidence files={dispute.files} />
    {(dispute.status === 'awaiting_response' || dispute.status === 'open') && dispute.respondBy && <p className="muted">Ответ ожидается до {disputeDate(dispute.respondBy)}</p>}
    {active && dispute.reviewFrom && <p className="muted">Ориентир пилота на рассмотрение — 5–10 рабочих дней, до {fullDate(dispute.reviewBy.slice(0, 10))}.</p>}
    {dispute.reply && <p className="dispute-comment"><strong>Ответ исполнителя</strong> {dispute.reply}</p>}
    {dispute.responses?.map((response, index) => <div key={`${response.at}/${index}`}>
      <p className="dispute-comment"><strong>{partyLabels[response.role]}</strong> {response.comment}</p>
      <Evidence files={response.files} />
    </div>)}
    {dispute.materialRequest && <p className="dispute-comment"><strong>Запрошены материалы</strong> {dispute.materialRequest.comment}</p>}
    {canReply && <>
      <TextArea label="Ответ по спору" value={comment} maxLength={1000} onChange={e => setComment(e.target.value)} />
      <DynamicField field={evidenceField} value={files} onChange={setFiles} />
      <Button onClick={() => act(d => replyDispute(d, stage.id, actor, { comment, files }), 'dispute_response', 'Ответ по спору отправлен')}>Отправить ответ</Button>
    </>}
    {canDiscuss && proposal && <div>
      <h4>Предложение об урегулировании</h4>
      <Decision decision={proposal} />
      {proposal.proposedBy === role ? <p className="muted">Ожидается согласие второй стороны</p> : <div className="button-row">
        <Button onClick={() => act(d => answerDisputeResolution(d, stage.id, actor, proposal.id, true), 'dispute_resolved', 'Спор урегулирован')}>Согласовать решение</Button>
        <Button variant="secondary" onClick={() => act(d => answerDisputeResolution(d, stage.id, actor, proposal.id, false), 'dispute_resolution_declined', 'Предложение отклонено')}>Отклонить решение</Button>
      </div>}
    </div>}
    {canDiscuss && !proposal && <>
      {action === 'materials' ? <>
        <TextArea label="Какие материалы нужны" required value={comment} onChange={e => setComment(e.target.value)} />
        <Button onClick={() => act(d => requestDisputeMaterials(d, stage.id, actor, comment), 'dispute_materials_requested', 'Запрошены дополнительные материалы')}>Отправить запрос</Button>
      </> : action === 'resolution' ? <>
        <Select label="Вариант урегулирования" value={kind} onChange={e => setKind(e.target.value)}>
          <option value="">Выберите вариант</option>
          {resolutions.map(item => <option key={item} value={item}>{disputeResolutionLabels[item]}</option>)}
        </Select>
        {kind === 'split' && <Input label="Сумма выплаты, ₽" type="number" min="0.01" step="0.01" max={(reserve - 1) / 100} value={amount} onChange={e => setAmount(e.target.value)} />}
        {kind !== 'rework' && kind && <p className="muted">Резерв этапа {money(reserve / 100)}</p>}
        <TextArea label="Обоснование решения" required value={comment} onChange={e => setComment(e.target.value)} />
        <Button onClick={() => act(d => proposeDisputeResolution(d, stage.id, actor, { kind, amount: kopecks(amount), comment }), 'dispute_resolution_proposed', 'Предложено решение спора')}>Отправить предложение</Button>
      </> : <div className="button-row">
        {resolutions.length > 0 && <Button variant="secondary" onClick={() => setAction('resolution')}>Предложить решение</Button>}
        <Button variant="ghost" onClick={() => setAction('materials')}>Запросить материалы</Button>
      </div>}
      {action && <Button variant="ghost" onClick={() => { setAction(''); setComment(''); setError(''); }}>Отмена</Button>}
    </>}
    {dispute.decision && <Decision decision={dispute.decision} />}
    <div className="button-row">
      {active && !dispute.operatorId && dispute.status !== 'expert' && <Button variant="ghost" onClick={() => act(d => escalateDispute(d, stage.id, actor), 'dispute_escalated', 'Обращение передано эксперту')}>Передать эксперту</Button>}
      {active && !dispute.operatorId && initiator === role && <Button variant="ghost" onClick={() => act(d => closeDispute(d, stage.id, actor), 'dispute_withdrawn', 'Спор отозван')}>Отозвать спор</Button>}
      {dispute.status === 'resolved' && !dispute.operatorId && <Button variant="ghost" onClick={() => act(d => closeDispute(d, stage.id, actor), 'dispute_closed', 'Спор закрыт')}>Закрыть обращение</Button>}
    </div>
    {errorMessage}
    {history.length > 0 && <details><summary>История обращения</summary><JournalEntries entries={history} /></details>}
    {stage.disputeHistory?.length > 0 && <details><summary>Предыдущие обращения</summary>{stage.disputeHistory.map((item, index) => <details key={item.id || index}>
      <summary>{item.reason} · {disputeStatusLabels[item.status]}</summary><JournalEntries entries={caseJournal(deal, stage.id, item.id)} />
    </details>)}</details>}
    <p className="small muted">Рассмотрение и расчёты в этом кабинете демонстрационные.</p>
  </section>;
}
