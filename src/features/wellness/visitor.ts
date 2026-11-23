/** Public explanations and read-only employee evidence. Never advances work or grants permissions. */
import type {Snapshot} from './runtime.ts';
import {employees,capable,type EmployeeId} from './employees.ts';
import {employeeView,handoffs} from './workflow.ts';
import {available} from './knowledge.ts';
export const visitorCopy={
 headline:'AI-Powered Operations Team',
 description:'Explore how eight specialized AI employees coordinate customer inquiries, orders, inventory, payments, deliveries and daily business operations through one connected system.',
 problem:'Running an online and physical store requires coordination between customer service, order processing, inventory, finance and delivery. When these activities are handled separately, delays, repeated work and missed updates become more likely.',
 solution:'Sitework brings these operations into one coordinated workflow, with assigned responsibilities, recorded handovers, approval checks and shared operational knowledge.',
 knowledge:'Employees can consult a shared knowledge library containing approved procedures and lessons from previous work. New lessons must be reviewed before they become available for future tasks.'
} as const;
// Display titles only. Original employee IDs, capabilities and scene labels remain intact.
export const visitorRoles:Record<EmployeeId,string>={
 'wellness:ceo':'AI CEO','wellness:secretary':'Executive Secretary','wellness:sales':'Sales & Customer Support',
 'wellness:orders':'Order Processing Officer','wellness:inventory':'Inventory Officer',
 'wellness:fulfillment':'Fulfillment & Delivery Officer','wellness:finance':'Finance Officer','wellness:quality':'Quality & Compliance Officer'
};
export const visitorWorkflow=[
 {title:'Customer Inquiry',owner:'wellness:sales',text:'Record the inquiry and intent. Unsupported health claims remain blocked.'},
 {title:'Order Processing',owner:'wellness:orders',text:'Create a validated order with products, quantities and a delivery address when required.'},
 {title:'Inventory Check',owner:'wellness:inventory',text:'Reserve available, unexpired stock. Missing or expired stock stays on hold.'},
 {title:'Payment Verification',owner:'wellness:finance',text:'Validate prepaid funds or check COD eligibility. A payment claim alone is not payment.'},
 {title:'Quality Review',owner:'wellness:quality',text:'Review the exact order version. Blocking conditions take priority over outcome targets.'},
 {title:'Fulfillment & Delivery',owner:'wellness:fulfillment',text:'Record a store handover or the planned J&T Express pickup/drop-off path. Shipment updates are recorded within the workflow, not a live connection.'},
 {title:'Finance Reconciliation',owner:'wellness:finance',text:'Reconcile recorded funds. COD collection and remittance are separate from delivery.'},
 {title:'Operational Reporting',owner:'wellness:ceo',text:'Summarize recorded work and exceptions. Reports are separate scheduled tasks, not a reporting stage appended to every order.'}
] as const satisfies readonly {title:string;owner:EmployeeId;text:string}[];
export const visitorExceptions=[
 {title:'Walk-in purchases',text:'Use store handover rather than courier stages; cash still requires recorded validation.'},
 {title:'Cash on delivery',text:'Eligibility, delivery, collection, remittance and reconciliation remain separate checks.'},
 {title:'Missing or expired stock',text:'Allocation guards stop the order. Returned stock is quarantined rather than automatically made saleable.'},
 {title:'Incomplete addresses',text:'Online orders require a complete address before readiness; there is no automatic address correction.'},
 {title:'Failed deliveries & returns',text:'A failed attempt leads to return review, physical return and inspection; it is not a successful sale.'},
 {title:'Refund reviews',text:'Refunds require the existing review and cannot exceed captured funds less earlier refunds.'},
 {title:'Customer complaints',text:'Customer support has inquiry, follow-up and customer-review stages. Dedicated complaint cases and complaint-resolution outcomes are not implemented.'},
 {title:'Approval exceptions',text:'Holds, stale versions and unsupported product claims prevent approval. Knowledge publication grants no order or payment permission.'}
] as const;
export function employeeExplorer(s:Snapshot,id:EmployeeId){
 const detail=employeeView(s,id);
 const own=(task?:string)=>!!task&&task.startsWith(s.run+'-TASK-');
 const events=[...new Map(s.events.filter(e=>own(e.task)).map(e=>[e.sequence,e])).values()];
 const completed=[...new Map(events.filter(e=>e.type==='StageCompleted'&&e.actor===id&&e.step&&capable(id,e.step)&&s.tasks.find(t=>t.id===e.task)?.stages.some(v=>v.owner===id&&v.step===e.step)).map(e=>[`${e.task}:${e.step}`,e])).values()];
 const transfers=[...new Map(handoffs(s).filter(e=>own(e.task)&&(e.actor===id||e.receiver===id)).map(e=>[`${e.task}:${e.actor}:${e.receiver}:${e.step}`,e])).values()];
 const consultations=[...new Map(s.knowledge.uses.filter(u=>own(u.task)&&u.employee===id).map(u=>[u.id,u])).values()];
 const successful=[...new Map(s.knowledge.history.filter(e=>own(e.task)&&e.employee===id&&e.type==='ProcedureUsed'&&e.outcome==='existing_domain_stage_completed').map(e=>[e.id,e])).values()];
 const assignments=[...new Map([...(detail.assigned?[detail.assigned]:[]),...detail.pending,...detail.blocked].map(t=>[t.id,t])).values()];
 return {title:visitorRoles[id],detail,completed,transfers,consultations,successful,assignments,procedures:available(s.knowledge,id),roles:employees.length};
}
