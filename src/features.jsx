import React,{useEffect,useState} from 'react';
import QRCode from 'qrcode';
import {Bell,Share2,Clock3,ArrowRight} from 'lucide-react';
import {Modal,Button,Input,Badge,Card} from './ui.jsx';
import {money,outstandingAmount} from './model.js';
import {journalTime} from './journal.js';
import {reservedAmount,frozenAmount} from './protection.js';
import {invitationTarget} from './participants.js';
import {dealTitle} from './deal-names.js';
export function InviteQR({url,notify}) {
  const [qr,setQR]=useState('');
  useEffect(()=>{let active=true;QRCode.toDataURL(url,{width:220,margin:2,errorCorrectionLevel:'M'}).then(v=>active&&setQR(v));return()=>{active=false}},[url]);
  return <><div className="invite-qr">{qr&&<img src={qr} width="180" height="180" alt="QR-код со ссылкой на сделку"/>}<div><strong>Пригласите заказчика</strong><p>Ссылка открывает условия, этапы и материалы</p></div></div><Button variant="secondary" icon={Share2} onClick={async()=>{try{if(navigator.share)await navigator.share({title:'ВТБ Гарант',url});else{await navigator.clipboard.writeText(url);notify('Ссылка скопирована – вставьте её в сообщение')}}catch(e){if(e.name!=='AbortError')notify('Используйте кнопку копирования ссылки')}}}>Поделиться</Button></>;
}
export function JoinDeal({deals,onClose,navigate,switchRole}) {
  const [value,setValue]=useState(''),[error,setError]=useState('');
  function open(){try{const target=invitationTarget(deals,value,location.origin);switchRole('client',target.clientId);navigate(`deal/${target.dealId}`);onClose()}catch(error){setError(error.message)}}
  return <Modal title="Открыть сделку по ссылке" onClose={onClose} footer={<Button icon={ArrowRight} onClick={open}>Посмотреть условия</Button>}><Input label="Ссылка на сделку" value={value} onChange={e=>{setValue(e.target.value);setError('')}} placeholder={`${location.origin}/?role=client#/deal/wedding`}/>{error&&<p role="alert" className="error-box">{error}</p>}<p className="muted">Здесь доступны сделки, сохранённые в этом браузере</p></Modal>;
}
export function Notifications({db,setDb,role,deals,navigate}) {
  const [open,setOpen]=useState(false);
  const events=deals.flatMap(d=>(d.events||[]).filter(e=>!e.audience || e.audience===role).map(e=>({...e,deal:d}))).sort((a,b)=>(b.createdAt||b.time).localeCompare(a.createdAt||a.time));
  const read=db.readEvents?.[role]||[];const unread=events.filter(e=>!read.includes(e.id)).length;
  const mark=ids=>setDb(prev=>({...prev,readEvents:{...prev.readEvents,[role]:[...new Set([...(prev.readEvents?.[role]||[]),...ids])]}}));
  return <><button className="notification-button icon-button" aria-label={`Уведомления${unread?` – ${unread} новых`:''}`} onClick={()=>setOpen(true)}><Bell size={21}/>{unread>0&&<span className="notification-count">{unread>9?'9+':unread}</span>}</button>{open&&<Modal title="Уведомления" onClose={()=>setOpen(false)}><div className="button-row"><Button variant="ghost" onClick={()=>mark(events.map(e=>e.id))}>Прочитать все</Button><Badge>{unread} новых</Badge></div><EventFeed events={events} read={read} onOpen={e=>{mark([e.id]);navigate(`deal/${e.deal.id}${e.stageId ? `/${e.stageId}` : ''}`);setOpen(false)}}/></Modal>}</>;
}
export function EventFeed({events,read=[],onOpen}) {
  return <div className="event-feed">{!events.length&&<p className="muted">Здесь появятся согласования, результаты и оплаты</p>}{events.slice(0,30).map(e=><button key={e.id} onClick={()=>onOpen(e)} className={read.includes(e.id)?'read':''}><span className="event-icon"><Clock3 size={18}/></span><span><strong>{e.text}</strong><small>{dealTitle(e.deal)} · {journalTime(e)}</small></span><ArrowRight size={16}/></button>)}</div>;
}
export function FundsSummary({deal}) {
  const reserved=reservedAmount(deal),frozen=frozenAmount(deal);
  return <Card className="funds-summary"><div><span><strong>Деньги по сделке</strong><small>Резерв, выплаты и предстоящие платежи</small></span></div><dl><div><dt>В резерве</dt><dd>{money(reserved)}</dd></div><div><dt>Из них приостановлено из-за спора</dt><dd>{money(frozen)}</dd></div><div><dt>Ещё не внесено</dt><dd>{money(outstandingAmount(deal))}</dd></div></dl></Card>;
}
