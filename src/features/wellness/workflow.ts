/** Read-only presentation of retained fictional evidence. Never issues commands. */
import type { Snapshot } from './runtime.ts';
import type { Event, Review, Task } from './coordinator.ts';
import { limits } from './coordinator.ts';
import { orderReadiness } from './domain.ts';
import { employees, capable, type Capability, type EmployeeId } from './employees.ts';
import { manila } from './clock.ts';
import { project, employeeActivity } from './projections.ts';
import { officePeople } from './office/projection.ts';
export const roleName = (id?: EmployeeId) => employees.find(e => e.id === id)?.name;
export const orderHref = (id: string) => `/wellness/orders#${encodeURIComponent(id)}`;
export const taskHref = (id: string) => `/wellness/activity#${encodeURIComponent(id)}`;
export const reviewHref = (id: string) => `/wellness/approvals#${encodeURIComponent(id)}`;
export function recordedTime(wall: number) {
    return new Intl.DateTimeFormat('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(wall) + ' PHT';
}
export function sessionSummary(s: Snapshot, wall: number) {
    return { ...project(s, wall), generated: s.counters.tasks, completedTasks: s.counters.completed,
        activeTasks: s.tasks.filter(t => ['InProgress', 'AwaitingReview'].includes(t.status)).length,
        pendingTasks: s.tasks.filter(t => t.status === 'Pending').length,
        waiting: s.tasks.filter(t => t.status === 'Waiting').length,
        escalated: s.tasks.filter(t => t.status === 'Escalated').length,
        retainedTasks: s.tasks.length, retainedReviews: s.reviews.length, retainedEvents: s.events.length,
        historyPruned: (s.events[0]?.sequence ?? 1) > 1,
        capacity: s.generationPause, skipped: s.counters.skippedSlots, limits };
}
export function reviewerDetails(s: Snapshot, r: Review, wall: number) {
    const task = s.tasks.find(t => t.id === r.task), order = s.domain.orders.find(o => o.id === task?.order);
    const assigned = task?.stages.find(stage => stage.step.endsWith('Review'));
    const decisionEvent = s.events.findLast(e => e.task === r.task && e.type === 'ReviewDecided' && e.actor === assigned?.owner && e.step === assigned?.step);
    const resolved = r.status === 'Approved' || r.status === 'Rejected';
    const blockers = [...new Set([...(order?.holds ?? []), ...(task?.reason && ['Waiting','Escalated'].includes(task.status) ? [task.reason] : []),
        ...(!resolved && task?.scenario.kind === 'order' && order?.status === 'Draft' ? orderReadiness(s.domain, order.id, manila(wall).date).blockers : [])])];
    const versionState = resolved ? 'Historical decision' : r.version === undefined ? 'Not bound yet' : !order ? 'Order unavailable' : r.version === order.version ? 'Current version matches' : 'Version changed · recheck required';
    const ready = !resolved && r.status === 'AwaitingReview' && task?.status === 'AwaitingReview' && task.stages[task.stage]?.step.endsWith('Review') && (order ? r.version === order.version : !task?.order && r.version === undefined) && (!blockers.length || task?.scenario.kind === 'healthClaim');
    return { task, order, assigned: assigned?.owner, decisionEvent, resolved, blockers, ready: !!ready, versionState,
        eligibility: resolved ? 'Recorded outcome · not a new approval' : ready ? task?.scenario.kind === 'healthClaim' ? 'Marked ready for rejection review · claim hold prevents approval' : 'Marked ready by coordinator · execution rechecks safeguards' : 'Waiting for coordinator preparation or recheck' };
}
export function employeeView(s: Snapshot, id: EmployeeId) {
    const person = officePeople(s).find(e => e.id === id)!;
    const activity = employeeActivity(s, id);
    const assigned = s.tasks.find(t => t.id === s.employees.find(e => e.id === id)?.task && t.stages[t.stage]?.owner === id && capable(id, t.stages[t.stage].step));
    const blocked = s.tasks.filter(t => ['Waiting','Escalated'].includes(t.status) && (t.stages[t.stage] ?? t.stages.at(-1))?.owner === id);
    const pending = s.tasks.filter(t => t.status === 'Pending' && t.stages[t.stage]?.owner === id);
    const task = assigned ?? blocked[0] ?? pending[0];
    return { ...person, ...activity, task, assigned, blocked, pending, state: person.onBreak ? 'On break' : s.pause ? 'Paused' : person.pose,
        reason: person.onBreak ? 'Scheduled two-minute break' : task?.reason ?? (pending.length && !assigned ? 'Pending assignment · no blocking reason recorded' : undefined),
        step: task?.stages[task.stage]?.step, order: task?.order, review: task?.review };
}
/** All retained supported handovers, including same-owner transitions (never a meeting). */
export function handoffs(s: Snapshot) {
    return s.events.filter(e => {
        if (e.type !== 'HandoverRecorded' || !e.actor || !e.receiver || !e.step) return false;
        const task = s.tasks.find(t => t.id === e.task);
        return !!task?.stages.some((stage, i) => i < task.stage && stage.owner === e.actor && stage.step === e.step && task.stages[i+1]?.owner === e.receiver && capable(stage.owner,stage.step) && capable(task.stages[i+1].owner,task.stages[i+1].step));
    }).map(e => ({ ...e, order: s.tasks.find(t => t.id === e.task)?.order }));
}
const stageTitles: Record<Capability,string> = {
    assign:'Request assigned', inquiry:'Customer inquiry', create:'Order created', reserve:'Inventory reserved', claim:'Prepaid payment submitted', verify:'Prepaid payment validated', codEligibility:'COD eligibility checked',
    orderReview:'Order review', confirm:'Order confirmed', handover:'J&T handover', transit:'In transit', outbound:'Out for delivery', deliver:'Delivery attempt', collect:'COD collection', remit:'COD remittance', reconcile:'Payment reconciled', complete:'Order completed',
    returnReview:'Return review', returnTransit:'Return in transit', receiveReturn:'Return received', inspect:'Returned stock inspection', proposeRefund:'Refund proposed', refundReview:'Refund review', settleRefund:'Refund settled',
    priorities:'Priorities recorded', report:'Report prepared', escalation:'Escalation recorded', reportReview:'Report review', monitor:'Inquiry monitoring', followup:'Local follow-up preparation', customerReview:'Customer support review', stockCheck:'Stock inspection', stockReview:'Inventory review', supplier:'Supplier appointment preparation', supplierReview:'Supplier review', paymentReview:'Payment review'
};
export type TimelineStatus = 'Completed'|'Current'|'Waiting'|'Escalated'|'Rejected'|'Not started'|'Stopped'|'History unavailable';
export interface TimelineStep { id:string; title:string; status:TimelineStatus; task?:string; review?:string; actor?:EmployeeId; assigned?:EmployeeId; event?:Event; note:string }
export function orderWorkflow(s: Snapshot, orderId: string) {
    const order = s.domain.orders.find(o => o.id === orderId);
    if (!order) return { order, tasks: [] as Task[], steps: [] as TimelineStep[], limited: true };
    const tasks = s.tasks.filter(t => t.order === order.id).sort((a,b) => a.sequence-b.sequence);
    const steps:TimelineStep[] = [];
    for (const task of tasks) {
        task.stages.forEach((stage,index) => {
            // A walk-in path has no courier leg. Do not render one even from an inconsistent fixture.
            if (order.channel === 'WalkIn' && ['transit','outbound','deliver','returnTransit','receiveReturn'].includes(stage.step)) return;
            const events = s.events.filter(e => e.task === task.id && e.step === stage.step && e.actor === stage.owner && capable(stage.owner,stage.step));
            const completed = events.findLast(e => e.type === 'StageCompleted');
            const decision = stage.step.endsWith('Review') ? events.findLast(e => e.type === 'ReviewDecided') : undefined;
            const current = index === task.stage;
            const blocked = current ? events.findLast(e => e.type === 'Waiting' || e.type === 'Escalated') : undefined;
            const started = current ? events.findLast(e => e.type === 'StageStarted') : undefined;
            const rejected = !!decision && s.reviews.some(r => r.task === task.id && r.status === 'Rejected');
            const stopped = ['Cancelled','ReviewRejected'].includes(order.status) || task.status === 'Rejected';
            const status:TimelineStatus = rejected ? 'Rejected' : completed ? 'Completed' : index < task.stage ? 'History unavailable' : stopped ? 'Stopped' : current && ['Waiting','Escalated'].includes(task.status) ? task.status as 'Waiting'|'Escalated' : current && task.started !== undefined ? 'Current' : 'Not started';
            const event = rejected ? decision : completed ?? blocked ?? started;
            steps.push({ id:`${task.id}-${index}`, title:stage.step === 'handover' && order.channel === 'WalkIn' ? 'Store handover' : stageTitles[stage.step], status, task:task.id, review:stage.step.endsWith('Review') ? task.review : undefined,
                actor:event?.actor, assigned:stage.owner, event,
                note: status === 'History unavailable' ? 'Completion event is outside retained history; actor and timestamp unavailable.' : event?.reason ?? (['Waiting','Escalated'].includes(status) ? task.reason ?? 'No blocking reason recorded' : status === 'Not started' ? 'Recorded task plan · no execution claimed' : status === 'Stopped' ? 'Remaining plan stopped; no execution claimed' : event ? 'Retained coordinator event' : 'No event timestamp available') });
        });
    }
    // Exceptional outcomes can be supported directly by state, without inventing a prior event or actor.
    const exception = order.status === 'Cancelled' ? 'Order cancelled' : order.shipment === 'DeliveryFailed' ? 'Delivery failed' : order.returnReceived ? 'Return received · stock quarantined' : order.shipment === 'ReturnInTransit' ? 'Return in transit' : undefined;
    if (exception) steps.push({id:`${order.id}-exception`,title:exception,status:order.status==='Cancelled'?'Stopped':order.shipment==='DeliveryFailed'?'Waiting':order.shipment==='ReturnInTransit'?'Current':'Completed',note:'Current order state · no actor or timestamp inferred'});
    if (order.refund) steps.push({id:`${order.id}-refund`,title:`Refund ${order.refund.status.toLowerCase()}`,status:order.refund.status==='Settled'?'Completed':order.refund.status==='Rejected'?'Rejected':'Waiting',note:'Current refund state · separate from sale completion; no actor or timestamp inferred'});
    return {order,tasks,steps,limited:!tasks.length || steps.some(step => step.status === 'History unavailable') || (s.events[0]?.sequence ?? 1)>1};
}
