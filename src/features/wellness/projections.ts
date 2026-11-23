import type { Snapshot } from './runtime.ts';
import { employees, type EmployeeId } from './employees.ts';
import { manila } from './clock.ts';
export function percent(n: number, total: number) { return total ? Math.round(n / total * 1000) / 10 : null; }
export function money(centavos: number) { return new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP' }).format(centavos / 100); }
export function duration(ms: number) { const s = Math.floor(ms / 1000); return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, '0')}s`; }
export function label(text: string) { return text.replace(/^wellness:/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replaceAll('_', ' '); }
/** Format a visible label only. Links and record lookups use the original ID. */
export function reference(id?: string) { return id ? id.replace(/^FIC-/, '') : '—'; }
export function project(s: Snapshot, wall: number) {
    const orders = s.domain.orders, resolved = s.counters.approved + s.counters.rejected;
    const byStatus = Object.fromEntries([...new Set(orders.map(o => o.status))].map(status => [status, orders.filter(o => o.status === status).length]));
    const cod = orders.filter(o => o.method === 'COD');
    const completed = orders.filter(o => o.status === 'Completed').length;
    const date = manila(wall).date;
    return { resolved, pending: s.counters.awaitingPreparation + s.counters.awaitingReview, approvalRate: percent(s.counters.approved, resolved), rejectionRate: percent(s.counters.rejected, resolved), byStatus, orders: orders.length, inquiries: s.domain.inquiries.length, completed, completionRate: percent(completed, orders.length), rate: s.active ? Math.round(s.counters.tasks * 60000 / s.active * 10) / 10 : 0, cod: cod.length, codReconciled: cod.filter(o => o.payment === 'Reconciled').length, validated: orders.filter(o => ['Validated', 'Reconciled'].includes(o.payment)).length, deliveryExceptions: orders.filter(o => ['DeliveryFailed', 'ReturnInTransit', 'Returned'].includes(o.shipment)).length, delivered: orders.filter(o => o.shipment === 'Delivered').length, captured: orders.reduce((n, o) => n + o.captured, 0), refunded: orders.reduce((n, o) => n + o.refunded, 0), inventory: s.domain.lots.map(l => ({ ...l, available: l.onHand - l.reserved - l.quarantined, expired: l.expiresOn <= date })), recent: [...s.events].reverse().slice(0, 16) };
}
export function employeeActivity(s: Snapshot, id: EmployeeId) {
    const e = s.employees.find(e => e.id === id)!;
    const active = s.tasks.find(t => t.id === e.task);
    const waiting = s.tasks.filter(t => ['Waiting', 'Escalated'].includes(t.status) && t.stages[t.stage]?.owner === id);
    const events = s.events.filter(ev => ev.actor === id || ev.receiver === id);
    const completed = events.filter(ev => ev.actor === id && ev.type === 'StageCompleted').length;
    const history = s.tasks.filter(t => events.some(ev => ev.task === t.id));
    return { name: employees.find(e => e.id === id)!.name, task: active, waiting, events: [...events].reverse().slice(0, 6), completed, history, state: e.onBreak ? 'On break' : s.pause ? 'Paused' : active ? (active.status === 'AwaitingReview' ? 'Reviewing' : 'Working') : waiting.length ? 'Waiting' : 'Idle', available: !e.onBreak };
}
export function orderHistory(s: Snapshot, id: string) { const tasks = s.tasks.filter(t => t.order === id); const ids = new Set(tasks.map(t => t.id)); return { tasks, events: s.events.filter(e => !!e.task && ids.has(e.task)) }; }
export function inventoryLabel(s: Snapshot, id: string, wall: number) { const o = s.domain.orders.find(o => o.id === id)!; if (o.returnReceived)
    return 'Returned · quarantined'; if (['Cancelled', 'ReviewRejected'].includes(o.status))
    return 'Released'; if (!['Draft', 'Confirmed'].includes(o.status))
    return 'Consumed at handover'; if (!o.allocations.length)
    return 'Not reserved'; return o.allocations.every(a => s.domain.lots.find(l => l.id === a.lot)!.expiresOn > manila(wall).date) ? 'Reserved' : 'Expiry hold'; }
