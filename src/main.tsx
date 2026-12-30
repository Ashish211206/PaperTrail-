import React, { useEffect, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { History, ListedOrder, OrderStage, Service } from '../server/domain';
import { Icon } from './icons';
import './style.css';
import './dialog.css';

type Meta = { today: string; stages: Record<OrderStage, string>; services: Record<Service, string> };
const stages: OrderStage[] = ['RECEIVED', 'DOCUMENTS_CHECKED', 'SUBMITTED', 'ISSUED', 'DELIVERED'];
const stageLabels: Record<OrderStage, string> = { RECEIVED: 'Received', DOCUMENTS_CHECKED: 'Documents checked', SUBMITTED: 'Submitted', ISSUED: 'Issued', DELIVERED: 'Delivered', ON_HOLD: 'On hold' };
const serviceLabels: Record<Service, string> = { POLICE_CERT: 'Police certificate', APOSTILLE: 'Apostille', FINGERPRINT: 'Fingerprinting' };
const urgencyLabels = { late: 'Late', 'at-risk': 'At risk', 'on-track': 'On track', delivered: 'Delivered' };
const descriptions: Record<OrderStage, string> = {
  RECEIVED: 'We have received your order and are preparing to review it.',
  DOCUMENTS_CHECKED: 'Your documents have been checked.',
  SUBMITTED: 'Your request has been submitted for processing.',
  ISSUED: 'Your document has been issued and is being prepared for delivery.',
  DELIVERED: 'Your document has been delivered.',
  ON_HOLD: 'Your order is temporarily on hold. Our team will help with the next steps.'
};
async function api<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(url, body === undefined ? undefined : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Something went wrong.');
  return data as T;
}
function dateLabel(date: string, withYear = false) {
  return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', ...(withYear ? { year: 'numeric' } : {}), timeZone: 'UTC' }).format(new Date(date + 'T00:00:00Z'));
}
function Badge({ value }: { value: ListedOrder['urgency'] }) {
  return <span className={'badge ' + value}><i />{urgencyLabels[value]}</span>;
}
function stepIndex(stage: OrderStage, heldFrom?: OrderStage | null) {
  return stages.indexOf(stage === 'ON_HOLD' ? heldFrom || 'RECEIVED' : stage);
}
function Progress({ stage, heldFrom }: { stage: OrderStage; heldFrom?: OrderStage | null }) {
  const n = stepIndex(stage, heldFrom);
  const label = stage === 'ON_HOLD' ? 'On hold at stage ' + (n + 1) + ' of 5' : 'Stage ' + (n + 1) + ' of 5';
  return <span className="progress" aria-label={label}>{stages.map((s, i) => <i key={s} className={i < n ? 'filled' : i === n ? 'current' : ''} />)}</span>;
}
function App() {
  const [page, setPage] = useState(location.pathname === '/track' ? 'track' : 'overview');
  const [orders, setOrders] = useState<ListedOrder[]>([]);
  const [queue, setQueue] = useState<ListedOrder[]>([]);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [stageFilter, setStageFilter] = useState('all');
  const [riskFilter, setRiskFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState('priority');
  async function refresh() {
    const [o, q, m] = await Promise.all([api<ListedOrder[]>('/api/orders'), api<ListedOrder[]>('/api/queue'), api<Meta>('/api/meta')]);
    setOrders(o); setQueue(q); setMeta(m);
  }
  useEffect(() => {
    if (location.pathname !== '/track') refresh().catch(e => setError(e.message)).finally(() => setLoading(false));
    else setLoading(false);
    const pop = () => { setPage(location.pathname === '/track' ? 'track' : 'overview'); setSelected(null); };
    window.addEventListener('popstate', pop);
    return () => window.removeEventListener('popstate', pop);
  }, []);
  useEffect(() => { document.title = page === 'track' ? 'PaperTrail · Track your order' : 'PaperTrail · Operations'; }, [page]);
  function navigate(p: string) {
    setPage(p); setSelected(null); setSearch(''); setStageFilter('all'); setRiskFilter('all');
    const url = p === 'track' ? '/track' : '/';
    if (location.pathname !== url) history.pushState({}, '', url);
    if (p !== 'track' && !meta) refresh().catch(e => setError(e.message));
  }
  const open = orders.filter(o => o.stage !== 'DELIVERED');
  const cards = [
    { label: 'Open orders', value: open.length, icon: 'layers', color: 'teal', filter: 'all', note: 'Across all services' },
    { label: 'Late', value: open.filter(o => o.urgency === 'late').length, icon: 'alert', color: 'coral', filter: 'late', note: 'Past the target date' },
    { label: 'At risk', value: open.filter(o => o.urgency === 'at-risk').length, icon: 'clock', color: 'amber', filter: 'at-risk', note: 'Due within 2 workdays' },
    { label: 'On hold', value: open.filter(o => o.stage === 'ON_HOLD').length, icon: 'pause', color: 'slate', filter: 'hold', note: 'Awaiting action' }
  ];
  const shown = (page === 'queue' ? queue : orders).filter(o =>
    (stageFilter === 'all' || o.stage === stageFilter) &&
    (riskFilter === 'all' || (riskFilter === 'hold' ? o.stage === 'ON_HOLD' : o.urgency === riskFilter)) &&
    (o.reference + ' ' + serviceLabels[o.service]).toLowerCase().includes(search.toLowerCase())
  ).sort((a, b) => page === 'queue' ? queue.findIndex(o => o.reference === a.reference) - queue.findIndex(o => o.reference === b.reference)
    : sort === 'priority'
      ? Number(a.stage === 'DELIVERED') - Number(b.stage === 'DELIVERED') || a.dueDate.localeCompare(b.dueDate) || a.reference.localeCompare(b.reference)
      : b.receivedAt.localeCompare(a.receivedAt) || a.reference.localeCompare(b.reference));
  const stageChoices = Object.entries(stageLabels).filter(([key]) => page === 'overview' || (key !== 'ON_HOLD' && key !== 'DELIVERED'));
  const current = orders.find(o => o.reference === selected);
  const pageTitle = page === 'queue' ? 'Daily priority queue' : page === 'track' ? 'Customer tracking' : 'Order overview';
  if (page === 'track') return <Tracking onBack={() => navigate('overview')}/>;
  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark"><Icon name="brand" size={25}/></span><div><strong>PaperTrail</strong><small>Operations workspace</small></div></div>
      <div className="nav-label">WORKSPACE</div>
      <nav>{[{ id: 'overview', icon: 'grid', label: 'Order overview' }, { id: 'queue', icon: 'list', label: 'Priority queue' }, { id: 'track', icon: 'search', label: 'Customer tracking' }].map(n =>
        <button key={n.id} className={'nav-item ' + (page === n.id ? 'active' : '')} onClick={() => navigate(n.id)}><Icon name={n.icon} size={19}/>{n.label}</button>)}</nav>
      <div className="side-bottom"><div className="side-icon"><Icon name="brand" size={19}/></div><div><b>PaperTrail workspace</b><small>Operations team</small></div></div>
    </aside>
    <main>
      <header className="topbar"><div className="crumb">Workspace <Icon name="chevron" size={15}/> <b>{pageTitle}</b></div><span className="team-tag"><span className="avatar">OT</span> Operations team</span></header>
      <div className="content">
      <>
        <div className="heading"><div><div className="eyebrow">OPERATIONS</div><h1>{pageTitle}</h1><p>{page === 'queue' ? 'The next 10 actionable orders, ranked for today.' : 'Monitor document orders and spot delays early.'}</p></div>
          {meta && <div className="date-chip"><Icon name="calendar" size={17}/>{dateLabel(meta.today, true)}</div>}</div>
        {error && <div className="error">{error} <button onClick={() => { setError(''); refresh().catch(e => setError(e.message)); }}>Retry</button></div>}
        {page === 'overview' && !loading && <section className="metrics" aria-label="Order summary">{cards.map(c =>
          <button className={'metric ' + c.color + (riskFilter === c.filter && stageFilter === 'all' && !search ? ' active' : '')} aria-pressed={riskFilter === c.filter && stageFilter === 'all' && !search} key={c.label} onClick={() => { setRiskFilter(c.filter); setStageFilter('all'); setSearch(''); }}>
            <div className="metric-top"><span className="metric-icon"><Icon name={c.icon} size={19}/></span><Icon name="chevron" size={15}/></div>
            <div className="metric-value">{c.value}</div><div className="metric-label">{c.label}</div><small>{c.note}</small>
          </button>)}</section>}
        {page === 'queue' && <div className="queue-note"><Icon name="spark"/><div><b>How this queue works</b><p>Late orders come first, followed by at-risk and on-track orders. Within each group, the earliest target or customer need date wins. Held and delivered orders are excluded.</p></div></div>}
        <section className="table-card">
          <div className="table-heading"><div><h2>{page === 'queue' ? 'Today’s work list' : 'All orders'}</h2><p>{loading ? 'Loading orders…' : shown.length + ' ' + (shown.length === 1 ? 'order' : 'orders') + ' shown'}</p></div>
            {page === 'overview' && <button className="outline" onClick={() => navigate('queue')}><Icon name="spark" size={16}/> View priority queue <Icon name="arrow" size={16}/></button>}</div>
          <div className="filters">
            <label className="search-box"><Icon name="search" size={17}/><input placeholder="Search reference or service" value={search} onChange={e => setSearch(e.target.value)}/></label>
            <label className="select-box"><Icon name="filter" size={15}/><select aria-label="Filter by stage" value={stageFilter} onChange={e => setStageFilter(e.target.value)}><option value="all">All stages</option>{stageChoices.map(([k,v]) => <option key={k} value={k}>{v}</option>)}</select><Icon name="down" size={14}/></label>
            <label className="select-box"><select aria-label="Filter by urgency" value={riskFilter} onChange={e => setRiskFilter(e.target.value)}><option value="all">All statuses</option><option value="late">Late</option><option value="at-risk">At risk</option><option value="on-track">On track</option>{page === 'overview' && <><option value="delivered">Delivered</option><option value="hold">On hold</option></>}</select><Icon name="down" size={14}/></label>
            {page === 'overview' && <label className="select-box"><select aria-label="Sort orders" value={sort} onChange={e => setSort(e.target.value)}><option value="priority">Open, then due date</option><option value="recent">Newest first</option></select><Icon name="down" size={14}/></label>}
          </div>
          <div className="table-scroll"><table><thead><tr>{page === 'queue' && <th>#</th>}<th>Order</th><th>Current stage</th><th>Due date</th><th>Need by</th><th>Status</th><th></th></tr></thead>
            <tbody>{shown.map(o => <tr key={o.reference} className={selected === o.reference ? 'selected' : ''} onClick={() => setSelected(o.reference)}>
              {page === 'queue' && <td className="rank">{queue.findIndex(item => item.reference === o.reference) + 1}</td>}
              <td><button className="ref-button" onClick={e => { e.stopPropagation(); setSelected(o.reference); }}>{o.reference}</button><small className="cell-sub">{serviceLabels[o.service]}</small></td>
              <td><span className="stage-text">{stageLabels[o.stage]}</span><Progress stage={o.stage} heldFrom={o.heldFrom}/></td>
              <td className="due">{dateLabel(o.dueDate)}</td>
              <td className={o.neededBy && o.neededBy < o.dueDate ? 'need-soon' : ''}>{o.neededBy ? dateLabel(o.neededBy) : '—'}</td>
              <td><Badge value={o.urgency}/></td><td><Icon name="chevron" size={16}/></td>
            </tr>)}</tbody></table>
            {!shown.length && <div className="empty">{loading ? 'Loading orders…' : 'No orders match these filters.'}</div>}
          </div>
          <div className="table-foot">Select an order to view its details and history.</div>
        </section>
      </>
      </div>
    </main>
    {current && <OrderPanel key={current.reference} order={current} onClose={() => setSelected(null)} onChange={refresh}/>}
  </div>;
}

function OrderPanel({ order, onClose, onChange }: { order: ListedOrder; onClose: () => void; onChange: () => Promise<void> }) {
  const dialogRef = useRef<HTMLElement>(null);
  const [historyRows, setHistoryRows] = useState<History[]>([]);
  const [actor, setActor] = useState('');
  const [reason, setReason] = useState('');
  const [holding, setHolding] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function loadHistory() { setHistoryRows(await api<History[]>('/api/orders/' + encodeURIComponent(order.reference) + '/history')); }
  useEffect(() => { loadHistory().catch(e => setError(e.message)); }, [order.reference]);
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    dialogRef.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      previousFocus?.focus();
    };
  }, []);
  useEffect(() => {
    const handle = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { onClose(); return; }
      if (e.key !== 'Tab') return;
      const items = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(
        'button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href]'
      ) || []);
      if (!items.length) return;
      if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items.at(-1)?.focus(); }
      else if (!e.shiftKey && document.activeElement === items.at(-1)) { e.preventDefault(); items[0].focus(); }
    };
    window.addEventListener('keydown', handle);
    return () => window.removeEventListener('keydown', handle);
  }, [onClose]);
  async function act(action: string) {
    setError(''); setBusy(true);
    try {
      await api('/api/orders/' + encodeURIComponent(order.reference) + '/actions', { action, actor, reason });
      setHolding(false); setReason(''); await onChange(); await loadHistory();
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  return <div className="overlay" onMouseDown={onClose}><section ref={dialogRef} className="drawer" role="dialog" aria-modal="true" aria-label={'Order ' + order.reference} onMouseDown={e => e.stopPropagation()}>
    <div className="drawer-head"><div><div className="eyebrow">ORDER DETAILS</div><h2>{order.reference}</h2></div><button className="icon-button" aria-label="Close details" onClick={onClose}><Icon name="close"/></button></div>
    <div className="drawer-body">
      <div className="detail-status"><Badge value={order.urgency}/><span className="stage-pill">{stageLabels[order.stage]}</span></div>
      <dl className="detail-grid"><div><dt>Service</dt><dd>{serviceLabels[order.service]}</dd></div><div><dt>Due date</dt><dd>{dateLabel(order.dueDate, true)}</dd></div>
        <div><dt>Received</dt><dd>{dateLabel(order.receivedAt, true)}</dd></div><div><dt>Stage since</dt><dd>{dateLabel(order.stageSince, true)}</dd></div>
        <div><dt>Customer email</dt><dd>{order.email}</dd></div><div><dt>Customer need date</dt><dd>{order.neededBy ? dateLabel(order.neededBy, true) : 'Not provided'}</dd></div></dl>
      <div className="stage-steps">{stages.map((s, i) => { const step = stepIndex(order.stage, order.heldFrom); return <div key={s} className={i < step ? 'done' : i === step ? 'current' : ''}><span>{i + 1}</span>{stageLabels[s]}</div>; })}</div>
      {order.stage === 'ON_HOLD' && <div className="hold-note"><b>Hold reason</b><p>{order.holdReason}</p></div>}
      {order.stage !== 'DELIVERED' && <div className="actions"><h3>Update order</h3>
        <label>Your name<input value={actor} maxLength={80} placeholder="Enter your name" onChange={e => setActor(e.target.value)}/></label>
        {holding && order.stage !== 'ON_HOLD' && <label>Reason for hold<textarea value={reason} maxLength={500} placeholder="Explain why work is paused" onChange={e => setReason(e.target.value)}/></label>}
        <div className="action-buttons">{order.stage === 'ON_HOLD' ? <button className="primary" disabled={busy || !actor.trim()} onClick={() => act('resume')}>Remove hold</button>
          : holding ? <><button className="primary" disabled={busy || !actor.trim() || !reason.trim()} onClick={() => act('hold')}>Confirm hold</button><button className="outline" onClick={() => setHolding(false)}>Cancel</button></>
          : <><button className="primary" disabled={busy || !actor.trim()} onClick={() => act('advance')}>Advance to {stageLabels[stages[stages.indexOf(order.stage) + 1]]}</button><button className="outline" onClick={() => setHolding(true)}>Put on hold</button></>}</div>
      </div>}
      {error && <div className="error">{error}</div>}
      <div className="history"><h3><Icon name="history" size={18}/> Order history</h3>{historyRows.length ? historyRows.map(h => <div className="history-row" key={h.id}><b>{h.detail}</b><small>{h.actor} · {new Date(h.changedAt).toLocaleString()}</small></div>) : <p>No changes recorded in this app yet.</p>}</div>
    </div>
  </section></div>;
}

function Tracking({ onBack }: { onBack: () => void }) {
  const [reference, setReference] = useState('');
  const [email, setEmail] = useState('');
  const [result, setResult] = useState<{ reference: string; service: string; stage: OrderStage; dueDate: string } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  function edit(field: 'reference' | 'email', value: string) {
    if (field === 'reference') setReference(value); else setEmail(value);
    setResult(null); setError('');
  }
  async function submit(e: FormEvent) {
    e.preventDefault(); setError(''); setResult(null); setBusy(true);
    try { setResult(await api('/api/track', { reference, email })); }
    catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  return <div className="tracking-page"><div className="tracking-brand"><span className="brand-mark"><Icon name="brand" size={24}/></span><strong>PaperTrail</strong></div>
    <div className="tracking-card"><div className="eyebrow">CUSTOMER PORTAL</div><h1>Track your order</h1><p>Enter your order reference and email to see your document’s progress.</p>
      <form onSubmit={submit}><label>Order reference<input required value={reference} onChange={e => edit('reference', e.target.value)} placeholder="e.g. PT-1041"/></label>
        <label>Email address<input required type="email" value={email} onChange={e => edit('email', e.target.value)} placeholder="you@example.com"/></label>
        <button className="primary" disabled={busy}>{busy ? 'Searching…' : 'Check status'} <Icon name="arrow" size={17}/></button></form>
      {error && <div className="error">{error}</div>}
      {result && <div className="tracking-result"><div className="eyebrow">{result.reference} · {result.service}</div><h2>{stageLabels[result.stage]}</h2><p>{descriptions[result.stage]}</p>{result.stage !== 'ON_HOLD' && <Progress stage={result.stage}/>}<small>Target date: {dateLabel(result.dueDate, true)}</small></div>}
    </div><button type="button" className="back-link" onClick={onBack}>Operations workspace</button>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App/>);
