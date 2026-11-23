/** Read-only presentation of existing records. Never authorizes or changes a workflow. */
import type {OwnerRequest} from './coordinator.ts';
import type {Snapshot} from './runtime.ts';
import {orderReadiness} from './domain.ts';
import {money, label, reference} from './projections.ts';
import {manila} from './clock.ts';
import {roleName} from './workflow.ts';

export function shortApprovalReference(id: string) {
    const match = /^FIC-SWS-[A-Z0-9]+-(TASK|ORDER)-(\d+)(-REVIEW)?$/.exec(id);
    return match ? `${match[1]}-${match[2].padStart(3,'0')}${match[3] ? ' review' : ''}` : reference(id);
}
export function approvalCycle(run: string, runs: readonly string[]) {
    const body = run.replace(/^FIC-SWS-/,'');
    const prefix = body.slice(0,8);
    const collision = runs.some(other => other !== run && other.replace(/^FIC-SWS-/,'').slice(0,8) === prefix);
    return `Cycle ${collision ? body : prefix}`;
}
export function approvalDecisionLabel(request: OwnerRequest) {
    return request.status==='Approved'?(request.source==='Owner'?'Approved by owner':'Approved automatically'):request.status==='Rejected'?'Rejected by owner':'Pending';
}
export interface ApprovalCard {
    title: string; employee: string; reason: string;
    details: {label:string; value:string}[];
    products: {name:string;quantity:number;unitPrice:string}[];
    recommendation: string;
    approveImpact: string; rejectImpact: string;
}
const steps: Record<string,{title:string;reason:string;approve:string;reject:string}> = {
    paymentReview: {title:'Review cash-on-delivery payment',reason:'Finance has prepared a cash-on-delivery review. Check the recorded collection and remittance before allowing the payment reconciliation step.',approve:'Complete this payment review and allow the existing reconciliation and order-completion steps to run if their checks pass. This decision does not receive or record new money.',reject:'Stop this reconciliation task. The order remains unresolved; its recorded payments are not reversed.'},
    orderReview: {title:'Review customer order',reason:'This order is awaiting its existing order-review step. Check payment readiness, reserved stock and any recorded concerns before confirmation.',approve:'Record the order review as approved. Existing confirmation, stock handover and delivery checks still apply.',reject:'Reject the order review and stop this task. Existing reservations are released by the order rejection rule; any recorded payment remains subject to the separate refund process.'},
    returnReview: {title:'Review customer return',reason:'The recorded delivery failed and the return workflow is awaiting review. Check the order and delivery record before allowing return handling.',approve:'Authorize the existing return-handling steps. Once received, returned allocated units are restored to stock in quarantine. Refund approval and settlement remain separate.',reject:'Stop this return task. No return receipt, stock restoration or refund is authorized by this decision; the parent case can remain unresolved.'},
    refundReview: {title:'Review proposed refund',reason:'A refund proposal is recorded and awaiting its existing refund-review step. Review the proposed amount and recorded payment and refund balances.',approve:'Approve the recorded refund proposal and allow its existing settlement step to run only if the refund safeguards pass.',reject:'Reject the refund proposal and stop this task. The proposed refund will not be settled.'},
    stockReview: {title:'Review stock availability',reason:'The stock-check stage has prepared a summary for review. Review current stock and expiry information before completing this task.',approve:'Complete the stock review. This review does not purchase stock, change stock balances or allocate an order.',reject:'Stop the stock-review task. Existing inventory balances are unchanged.'},
    supplierReview: {title:'Review supplier appointment proposal',reason:'A supplier proposal has been prepared for review. Appointment details may be incomplete in the current records.',approve:'Complete the proposal review. This workflow does not contact a supplier or book an appointment.',reject:'Stop the supplier-proposal task. No appointment or supplier communication is created.'},
    customerReview: {title:'Review customer support work',reason:'Customer inquiry monitoring or follow-up has been prepared for review. Check the recorded work before completing this task.',approve:'Complete the customer-support review. A monitoring task may queue its existing follow-up; no message is sent.',reject:'Stop this customer-support task. Its next steps will not run.'},
    reportReview: {title:'Review operations report',reason:'The reporting stage has prepared an operations summary for review. Check the available task and activity records.',approve:'Complete the report review. This action changes no order, payment, stock balance or published knowledge.',reject:'Stop the reporting task. No business transaction is reversed.'},
};
export function approvalCard(s: Snapshot, request: OwnerRequest, wall: number): ApprovalCard {
    const task = s.tasks.find(t=>t.id===request.task);
    const order = s.domain.orders.find(o=>o.id===request.order);
    const known = steps[request.step];
    const details: ApprovalCard['details'] = [];
    const add = (name:string,value:string|undefined) => details.push({label:name,value:value??'Not recorded'});
    let reason = known?.reason ?? 'This request is awaiting owner review. Detailed supporting information is not available.';
    if (!task || (request.order && !order)) reason = 'Some supporting business records are not available. Manual review is required; the existing workflow checks still apply.';
    if (request.run !== s.run || (order && request.version !== order.version))
        add('Record status','The records differ from this request. The existing current-version check must pass before a decision can be saved.');
    if(order) {
        add('Order',shortApprovalReference(order.id));add('Order amount',money(order.total));
        add('Payment method',order.method==='BankTransfer'?'Bank transfer':order.method==='COD'?'Cash on delivery':order.method);
        add('Payment status',order.method==='COD'&&order.payment==='AwaitingRemittance'?'Remittance recorded; not reconciled':label(order.payment));add('Delivery status',label(order.shipment));
        add('Recorded concerns',order.holds.length ? order.holds.map(label).join(' · ') : 'No concern recorded');
        if(request.step==='paymentReview') {
            add('Expected payment',money(order.total));
            const collectionRecorded = order.method==='COD' && (order.collected>0 || ['Collected','AwaitingRemittance','Reconciled','PaymentException'].includes(order.payment));
            add('Recorded collection',collectionRecorded?money(order.collected):undefined);
            add('Recorded remittance',order.method==='COD' && ['AwaitingRemittance','Reconciled'].includes(order.payment)?money(order.captured):undefined);
            add('Reconciliation',order.payment==='Reconciled'?'Reconciled':'Not reconciled');
        }
        if(request.step==='orderReview') {
            let validation='Not available';
            try {const result=orderReadiness(s.domain,order.id,manila(wall).date);validation=result.blockers.length?result.blockers.map(label).join(' · '):'No blocker in the current order-readiness check';} catch { /* Missing records must not become evidence of success. */ }
            add('Current validation',validation);
            add('Reserved units',order.allocations.length ? String(order.allocations.reduce((n,a)=>n+a.quantity,0)) : 'No allocation recorded');
        }
        if(request.step==='returnReview') {
            add('Return reason',undefined);
            add('Return receipt',order.returnReceived?'Received':'Not received');
            add('Inspection result','Not recorded');
            add('Inventory impact',order.returnReceived?'Received allocated units are held in quarantine':'No returned stock has been received');
            add('Returned item quantities',order.returnReceived?'The allocated order quantities were received by the existing whole-order return flow':'Not recorded; the products below are order items, not proof of returned quantities');
            add('Refund status',order.refund?.status ?? 'No refund proposal recorded');
        }
        if(request.step==='refundReview') {
            add('Proposed refund',order.refund?money(order.refund.amount):undefined);
            add('Refund status',order.refund?.status);
            add('Recorded payment balance',money(order.captured));add('Already refunded',money(order.refunded));
        }
        if(request.step==='orderReview' || request.step==='returnReview') {
            for(const line of order.lines) {
                const lots=s.domain.lots.filter(l=>l.sku===line.sku);
                add(`Current available ${s.domain.catalog.find(p=>p.sku===line.sku)?.name??line.sku}`,lots.length?String(lots.filter(l=>l.expiresOn>manila(wall).date).reduce((n,l)=>n+l.onHand-l.reserved-l.quarantined,0))+' units (excludes expired, reserved and quarantined stock)':undefined);
            }
        }
    } else if (!request.order) {
        add('Prepared task summary',task?.summary?'Prepared summary is recorded':'Not recorded');
        if(request.step==='stockReview') {
            add('Stock lots recorded',String(s.domain.lots.length));
            add('Expired stock lots',String(s.domain.lots.filter(l=>l.expiresOn<=manila(wall).date).length));
        }
        if(request.step==='supplierReview') add('Appointment time',undefined);
        if(request.step==='reportReview') add('Available activity records',String(s.events.length));
    } else add('Order information',undefined);
    if(task?.reason) add('Recorded task exception',label(task.reason));
    return {
        title:known?.title??'Review business request',employee:roleName(request.employee)??'Requesting employee not recorded',reason,details,
        products:(order?.lines??[]).map(line=>({name:s.domain.catalog.find(p=>p.sku===line.sku)?.name??line.sku,quantity:line.quantity,unitPrice:money(line.price)})),
        recommendation:'Manual review required',
        approveImpact:known?.approve??'Attempt the existing review step only if its current records and safeguards allow it. No additional permission is granted.',
        rejectImpact:known?.reject??'Stop the requested task without performing the rejected action.',
    };
}
