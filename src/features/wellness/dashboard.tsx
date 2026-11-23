'use client';
import Link from 'next/link';
import {OwnerApprovals} from './owner-ui';
import {EmployeeKnowledge} from './knowledge-ui';
import WellnessOffice from './office/office-loader';
import { employeeView } from './workflow';
import { intakeExplanation, publicTeamStatus, taskDescription } from './public-presentation';
import { SessionFacts, OperationsPulse, OrderDisclosure, OrderTimeline, ReviewRegister, Coordination, TaskRegister, Workload, PerformanceFacts, RecordLink } from './workflow-ui';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import { useWellness } from './provider';
import { project, employeeActivity, orderHistory, inventoryLabel, money, duration, label, reference } from './projections';
import { manila } from './clock';
import { wellnessCatalog } from './catalog';
import { employees } from './employees';
import type { Snapshot } from './runtime';
const links = [['/wellness/approvals#owner-access', 'Owner Login', '○'], ['/wellness/intelligence', 'Operational Intelligence', '◈'], ['/wellness', 'Operations Center', '◫'], ['/wellness/orders', 'Order Management', '▤'], ['/wellness/approvals', 'Approval Center', '◇'], ['/wellness/activity', 'Employee Activity', '◉'], ['/wellness/performance', 'Business Performance', '↗'], ['/wellness/knowledge', 'Shared Second Brain', '▧']] as const;
const titles = { overview: ['Operations Center', 'A clear view of the work, as it happens.'], orders: ['Order Management', 'From first inquiry to fulfillment, with every step accounted for.'], approvals: ['Approval Center', 'Observed outcomes. Clear reasons. Recorded decisions.'], activity: ['Employee Activity', 'Eight specialists. One coordinated workflow.'], performance: ['Business Performance', 'Orders, payments and delivery outcomes.'] } as const;
const time = (wall: number) => new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(wall);
function Status({ value }: {
    value: string;
}) { const tone = ['Approved', 'Completed', 'Reconciled', 'Delivered', 'Validated'].includes(value) ? 'good' : ['Rejected', 'Escalated', 'ReviewRejected', 'PaymentException', 'DeliveryFailed'].includes(value) ? 'bad' : ['Waiting', 'AwaitingReview', 'AwaitingPreparation', 'On break', 'Paused'].includes(value) ? 'warn' : ''; return <span className={`w-status ${tone}`}><i />{label(value)}</span>; }
function Panel({ title, aside, children }: {
    title: string;
    aside?: ReactNode;
    children: ReactNode;
}) { return <section className="w-panel"><div className="w-panel-head"><h2>{title}</h2>{aside}</div>{children}</section>; }
function Stat({ title, value, note }: {
    title: string;
    value: ReactNode;
    note: string;
}) { return <div className="w-stat"><span>{title}</span><strong>{value}</strong><small>{note}</small></div>; }
function Empty({ children }: {
    children: ReactNode;
}) { return <div className="w-empty">{children}</div>; }
function Feed({ events }: {
    events: Snapshot['events'];
}) { return events.length ? <ol className="w-feed">{events.map(e => <li key={e.sequence}><span className="w-feed-dot"/><div><strong>{label(e.type)}</strong><p>{e.actor ? employees.find(p => p.id === e.actor)?.name : 'Coordinator'}{e.receiver ? ` → ${employees.find(p => p.id === e.receiver)?.name}` : ''}{e.step ? ` · ${label(e.step)}` : ''}</p>{e.reason && <small>{label(e.reason)}</small>}<small className="w-ref">{reference(e.task)}</small></div><time>{time(e.wall)}<small>PHT</small></time></li>)}</ol> : <Empty>Activity appears only when the coordinator records it.</Empty>; }
export function WellnessShell({ children }: {
    children: ReactNode;
}) {
    const pathname = usePathname().replace(/\/$/, '') || '/';
    const { snapshot: s, wall, pause, resume, newRun, publicView, storageStatus, rolloverEnabled } = useWellness();
    const [confirm, setConfirm] = useState(false);
    return <div className="wellness"><a className="w-skip" href="#wellness-content">Skip to content</a><aside className="w-sidebar"><Link prefetch={false} className="w-brand" href="/wellness"><span className="w-mark">s<span>+</span></span><span>Sitework<small>WELLNESS STORE</small></span></Link><p className="w-nav-label">YOUR OPERATIONS</p><nav aria-label="Wellness navigation">{links.map(([href, name, icon]) => <Link prefetch={false} key={href} href={href} aria-current={pathname === href ? 'page' : undefined}><span aria-hidden="true">{icon}</span>{name}</Link>)}</nav><div className="w-side-bottom">{!publicView && <><span className="w-local-dot"/>Browser-local workspace<p>One run. No external connections.</p><a href="/">Portfolio home ↗</a></>}</div></aside>
 <div className="w-main"><header className="w-top"><span>Workspace <b>/</b> Wellness Store</span>{publicView ? <Link href="/wellness/intelligence#about-wellness">About / How it works</Link> : <span className="w-fiction">Fictional records · No external actions</span>}</header>{publicView ? <div className="w-runbar"><strong role="status">{storageStatus === 'preparing' ? 'Preparing AI Operations Team' : storageStatus === 'read-only' ? 'Viewing saved activity' : storageStatus === 'unavailable' ? 'AI Operations Team — Storage Attention Required' : `AI Operations Team — ${publicTeamStatus(s, rolloverEnabled)}`}</strong></div> : <div className="w-runbar"><div><span className={`w-run-dot ${s?.pause ? 'paused' : ''}`}/><strong>{!s ? 'Starting local run' : s.pause ? `Paused · ${label(s.pause)}` : s.generationPause ? `Intake paused · ${label(s.generationPause)}` : 'Run active'}</strong><span className="w-run-meta" data-testid="run-id" title={s?.run}>{s ? `Run ${s.run.slice(-8)} · ${duration(s.active)} eligible` : 'Initializing in this browser'}</span></div><div className="w-controls"><span className="w-clock">{wall ? time(wall) : '—'} <small>PHT</small></span><button onClick={s?.pause ? resume : pause} disabled={!s}>{s?.pause ? 'Resume' : 'Pause'}</button><button onClick={() => setConfirm(true)} disabled={!s}>New Run</button></div></div>}
 {!publicView && confirm && <div className="w-reset" role="alert"><div><strong>Start a new local run?</strong><p>The current fictional run will be discarded. There is no saved history.</p></div><button onClick={() => setConfirm(false)}>Keep this run</button><button className="w-primary" onClick={() => { newRun(); setConfirm(false); }}>Start new run</button></div>}
 <main id="wellness-content">{publicView && storageStatus === 'unavailable'
     ? <p role="alert">Work has stopped to protect your records. Check that this browser allows site storage, then reload. If the problem continues, keep the saved data and try again in a supported browser session.</p>
     : children}</main>{!publicView && <footer className="w-footer"><span>Current-run activity only · Memory-only history</span><span>Refresh or leave Wellness to end this run.</span></footer>}</div></div>;
}
export function WellnessView({ view }: {
    view: keyof typeof titles;
}) {
    const { snapshot: s, wall, publicView } = useWellness();
    const [title, subtitle] = titles[view];
    return <><div className="w-page-title"><div><p className="w-eyebrow">SITEWORK / WELLNESS</p><h1>{title}</h1><p>{subtitle}</p></div><span className="w-date">{wall ? new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'long', day: 'numeric', year: 'numeric' }).format(wall) : 'Local workspace'}</span></div>{s && !publicView && <SessionFacts s={s} wall={wall}/ >}{!s ? <Panel title="Preparing your workspace"><Empty>Preparing operations…</Empty></Panel> : view === 'overview' ? <Overview s={s} wall={wall}/> : view === 'orders' ? <Orders s={s} wall={wall}/> : view === 'approvals' ? <OwnerApprovals/> : view === 'activity' ? <Activity s={s}/> : <Performance s={s} wall={wall}/>}</>;
}
function Overview({ s, wall }: {
    s: Snapshot;
    wall: number;
}) {
    const p = project(s, wall);
    return <>{s.generationPause && <div className="w-notice"><strong>New work on hold</strong><p>{intakeExplanation(s.generationPause)}</p></div>}{s.cycle?.phase==='waiting_work' && <div className="w-notice"><p>The current cycle will stay open until its remaining orders, payments or stock reservations are resolved.</p></div>}{s.cycle?.phase==='waiting_review' && <div className="w-notice"><p>A required decision is still open. The team will keep the current records until it is resolved.</p></div>}{s.cycle && s.cycle.number>1 && s.cycle.phase==='active' && s.active<12000 && <div className="w-notice"><p>New business cycle started. Orders, inventory and financial activity have been refreshed.</p></div>}<div className="w-stats"><Stat title="Tasks created" value={s.counters.tasks} note={`${s.counters.completed} completed · current run`}/><Stat title="Pending reviews" value={p.pending} note={`${p.resolved} resolved outcomes`}/><Stat title="Orders" value={p.orders} note={`${p.completed} completed orders`}/><Stat title="Needs attention" value={s.counters.waitingOrEscalated} note="Tasks waiting or needing attention"/></div>
 <OperationsPulse s={s} wall={wall}/><div className="w-grid"><div><Panel title="Work in motion" aside={<Link prefetch={false} href="/wellness/activity">View team ↗</Link>}>{s.tasks.length ? <div className="w-task-list">{[...s.tasks].reverse().slice(0, 6).map(t => <div key={t.id}><div><strong>{taskDescription(t.scenario.kind)}</strong><p>{reference(t.id)} · {t.stages[t.stage] ? employees.find(e => e.id === t.stages[t.stage].owner)?.name : 'Workflow recorded'}</p>{t.reason && <small>{label(t.reason)}</small>}</div><Status value={t.status}/></div>)}</div> : <Empty>Work will appear as the team begins processing.</Empty>}</Panel><Panel title="Recent activity" aside={<span className="w-caption">Recorded events · PHT</span>}><Feed events={p.recent}/></Panel></div>
 <div><section className="w-focus"><span className="w-eyebrow">CURRENT OPERATIONAL FOCUS</span><h2>{label(s.focus)}</h2><p>Priorities follow Philippine time. Work advances only while this run is active.</p><div><strong>{duration(s.active)}</strong><span>eligible runtime</span></div></section><Panel title="Review outcomes"><div className="w-pair"><span>Approved</span><strong>{s.counters.approved}</strong></div><div className="w-pair"><span>Rejected</span><strong>{s.counters.rejected}</strong></div><p className="w-caption">Recorded outcomes · {p.resolved} resolved requests</p><Link className="w-link" prefetch={false} href="/wellness/approvals">Open Approval Center →</Link></Panel><Panel title="Fulfillment & inventory"><div className="w-pair"><span>Delivered shipments</span><strong>{p.delivered}</strong></div><div className="w-pair"><span>Delivery exceptions</span><strong>{p.deliveryExceptions}</strong></div>{Object.entries(p.byStatus).map(([status, n]) => <div className="w-pair" key={status}><span>{label(status)} orders</span><strong>{n}</strong></div>)}<Inventory s={s} wall={wall}/></Panel></div></div>
 <Workload s={s}/></>;
}
function Inventory({ s, wall }: {
    s: Snapshot;
    wall: number;
}) { return <div className="w-inventory">{project(s, wall).inventory.map(l => <div key={l.id}><strong>{reference(l.sku)}</strong><p>{l.available} available · {l.reserved} reserved · {l.quarantined} quarantined</p><small>{l.expired ? 'Expired · excluded from allocation' : l.available < 20 ? 'Low stock · watch threshold 20 units' : `Lot expiry ${l.expiresOn}`}</small></div>)}</div>; }
function Orders({ s, wall }: {
    s: Snapshot;
    wall: number;
}) {
    const today = manila(wall).date;
    const catalog = s.domain.catalog.filter(product => wellnessCatalog.some(item => item.sku === product.sku));
    return <><Panel title="Product catalog"><details><summary>See prices and stock</summary><div className="w-table-wrap"><table><thead><tr><th>Product</th><th>Unit price</th><th>Available units</th><th>Reserved units</th></tr></thead><tbody>{catalog.map(product => {
        const lots = s.domain.lots.filter(lot => lot.sku === product.sku);
        const available = lots.filter(lot => lot.expiresOn > today).reduce((total,lot) => total + lot.onHand - lot.reserved - lot.quarantined,0);
        return <tr key={product.sku}><td>{product.name}</td><td>{money(product.price)}</td><td>{available}</td><td>{lots.reduce((total,lot)=>total+lot.reserved,0)}</td></tr>;
    })}</tbody></table></div></details></Panel><Panel title="Orders in this run" aside={<span className="w-caption">{s.domain.orders.length} records · PHP</span>}>{!s.domain.orders.length ? <Empty>No order has been created yet. Orders will appear when the coordinator reaches order creation.</Empty> : <div className="w-order-list">{[...s.domain.orders].reverse().map(o => { const history = orderHistory(s, o.id); return <article key={o.id} id={o.id}><div className="w-order-title"><div><h2>{reference(o.id)}</h2><p>{o.channel} order</p></div><strong className="w-amount">{money(o.total)}</strong></div><div className="w-order-fields"><div><small>PRODUCTS</small>{o.lines.map(l => <strong key={l.sku}>{s.domain.catalog.find(p => p.sku === l.sku)?.name} × {l.quantity} · {money(l.price)} each · {money(l.price * l.quantity)}</strong>)}</div><div><small>PAYMENT</small><strong>{o.method}</strong><span>{label(o.payment)}</span></div><div><small>INVENTORY</small><strong>{inventoryLabel(s, o.id, wall)}</strong></div><div><small>FULFILLMENT</small><strong>{o.path ? `J&T · ${label(o.path)}` : o.channel === 'WalkIn' ? 'Store handover' : 'Awaiting courier path'}</strong><span>{label(o.shipment)}</span></div></div><div className="w-order-bottom"><Status value={o.status}/><span>Version {o.version}</span></div><OrderDisclosure><div className="w-details"><p className="w-ref">Order reference: {reference(o.id)}</p><p>Address: {o.address ? Object.values(o.address).join(', ') : o.channel === 'WalkIn' ? 'Not required for walk-in' : 'Not recorded'}</p><p>Exceptions: {[...o.holds, ...history.tasks.flatMap(t => t.reason ? [t.reason] : [])].map(label).join(' · ') || 'None recorded'}</p><p>Captured: {money(o.captured)} · Refunded: {money(o.refunded)}</p>{o.refund && <p>Refund: {label(o.refund.status)} · {money(o.refund.amount)}</p>}<p>Related tasks: {history.tasks.map(t => reference(t.id)).join(', ') || 'Older task details unavailable'}</p><OrderTimeline s={s} id={o.id}/><h3>Recent recorded events</h3><Feed events={history.events.slice(-18).reverse()}/><small>Shows recent activity.</small></div></OrderDisclosure></article>; })}</div>}</Panel></>;
}
function Approvals({ s, wall }: {
    s: Snapshot;
    wall: number;
}) {
    const resolved = s.counters.approved + s.counters.rejected;
    const approved = resolved ? Math.round(s.counters.approved / resolved * 1000) / 10 : null;
    const rejected = resolved ? Math.round(s.counters.rejected / resolved * 1000) / 10 : null;
    return <><div className="w-stats"><Stat title="Requests created" value={s.counters.requests} note="One unique request per task"/><Stat title="Awaiting preparation" value={s.counters.awaitingPreparation} note={`${s.counters.awaitingReview} awaiting review`}/><Stat title="Approved" value={s.counters.approved} note={approved === null ? 'No resolved sample yet' : `${approved}% of ${resolved} resolved requests`}/><Stat title="Rejected" value={s.counters.rejected} note={rejected === null ? 'No resolved sample yet' : `${rejected}% of ${resolved} resolved requests`}/></div><div className="w-notice"><strong>Generated outcomes, with safeguards.</strong><p>Approval checks take priority over outcome targets. {s.counters.waitingOrEscalated} tasks are waiting or escalated; these can include a parent with an already resolved review.</p></div><ReviewRegister s={s} wall={wall}/></>;
}
function Activity({ s }: { s: Snapshot }) {
 return <><div className="w-notice"><strong>Observed assignments from your current run.</strong><p>Select an employee to see recent work and reasons for delays.</p></div><WellnessOffice/><EmployeeKnowledge s={s}/><Coordination s={s}/><div className="w-employees">{employees.map(e=>{const a=employeeView(s,e.id);return <section className="w-panel w-employee" key={e.id}><div className="w-panel-head"><span className="w-initial">{e.name.split(' ').map(x=>x[0]).slice(0,2).join('')}</span><Status value={a.state}/></div><h2>{e.name}</h2><p>{a.reason?label(a.reason):'No delay reason recorded'}</p><div className="w-assignment"><small>CURRENT TASK</small><strong><RecordLink kind="task" id={a.task?.id}/></strong><p>{a.step?label(a.step):'No current stage'} · {a.pending.length} pending · {a.blocked.length} blocked</p>{a.order&&<p>Order: <RecordLink kind="order" id={a.order}/></p>}</div><div className="w-pair"><span>Recent completed steps</span><strong>{a.completed}</strong></div>{a.blocked.slice(0,3).map(t=><p className="w-caption" key={t.id}><RecordLink kind="task" id={t.id}/> · {label(t.reason??'No reason recorded')}</p>)}<details><summary>Handoffs & related work</summary><Feed events={a.events}/></details></section>;})}</div><TaskRegister s={s}/></>;
}
function Performance({ s, wall }: {
    s: Snapshot;
    wall: number;
}) { const {publicView}=useWellness(); const p = project(s, wall); return <><div className="w-stats"><Stat title="Inquiries observed" value={p.inquiries} note={`${p.orders} orders created`}/><Stat title="Order completion" value={p.completionRate === null ? '—' : `${p.completionRate}%`} note={`${p.completed} completed / ${p.orders} orders`}/>{!publicView && <><Stat title="Task generation rate" value={`${p.rate}/min`} note="Observed per eligible active minute"/><Stat title="Skipped slots" value={s.counters.skippedSlots} note={s.generationPause ? `Capacity: ${label(s.generationPause)}` : 'No current capacity hold'}/></>}</div>{!publicView && <PerformanceFacts s={s} wall={wall}/>}<div className="w-grid"><Panel title="Payment checks"><div className="w-pair"><span>Confirmed payments</span><strong>{p.validated}</strong></div><div className="w-pair"><span>COD orders</span><strong>{p.cod}</strong></div><div className="w-pair"><span>Cash-on-delivery payments confirmed</span><strong>{p.codReconciled}</strong></div><div className="w-pair"><span>Funds captured</span><strong>{money(p.captured)}</strong></div><div className="w-pair"><span>Refunds settled</span><strong>{money(p.refunded)}</strong></div><p className="w-caption">Amounts reflect scenario balances. Delivered COD is not automatically paid.</p></Panel><Panel title="Delivery & review outcomes"><div className="w-pair"><span>Delivered shipments</span><strong>{p.delivered}</strong></div><div className="w-pair"><span>Delivery exceptions / returns</span><strong>{p.deliveryExceptions}</strong></div><div className="w-pair"><span>Resolved reviews</span><strong>{p.resolved}</strong></div><div className="w-pair"><span>Observed approval share</span><strong>{p.approvalRate === null ? '—' : `${p.approvalRate}%`}</strong></div><div className="w-pair"><span>Observed rejection share</span><strong>{p.rejectionRate === null ? '—' : `${p.rejectionRate}%`}</strong></div><p className="w-caption">Sample size: {p.resolved} eligible resolved requests. Retained events: {s.events.length}/1,000.</p></Panel></div><Workload s={s}/></>; }
