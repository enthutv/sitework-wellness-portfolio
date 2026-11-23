/** Read-only, current-run intelligence. No commands, clocks, storage or external services. */
import type { Snapshot } from './runtime.ts';
import { employees, capable, type Capability, type EmployeeId } from './employees.ts';
import { employeeView, handoffs } from './workflow.ts';
import { available } from './knowledge.ts';
import { library } from './knowledge-library.ts';
const unique = <T,K>(rows: readonly T[], key:(row:T)=>K):T[] => [...new Map(rows.map(r=>[key(r),r])).values()];
export const responsibilities:Record<EmployeeId,string>={
 'wellness:ceo':'Review priorities, operational reporting and unresolved exceptions.',
 'wellness:secretary':'Coordinate assignments and prepare fictional supplier appointments.',
 'wellness:sales':'Handle inquiries, product wording and local customer follow-ups.',
 'wellness:orders':'Validate and create orders, confirm readiness and record completion.',
 'wellness:inventory':'Reserve unexpired stock, inspect inventory and quarantine returns.',
 'wellness:fulfillment':'Record store or courier handovers, delivery attempts and physical returns.',
 'wellness:finance':'Validate prepaid funds and COD reconciliation; prepare guarded refunds.',
 'wellness:quality':'Review exact versions, claim safety, returns, refunds and knowledge proposals.'
};
const groups: {title:string; steps:readonly Capability[]}[]=[
 {title:'Coordination & reporting',steps:['assign','supplier','supplierReview','priorities','report','reportReview','escalation']},
 {title:'Customer inquiry',steps:['inquiry','monitor','followup','customerReview']},
 {title:'Order processing',steps:['create','confirm','complete']},
 {title:'Inventory & expiry',steps:['reserve','stockCheck','stockReview','inspect']},
 {title:'Payment & COD',steps:['claim','verify','codEligibility','collect','remit','reconcile','paymentReview']},
 {title:'Quality review',steps:['orderReview','returnReview','refundReview']},
 {title:'Fulfillment & returns',steps:['handover','transit','outbound','deliver','returnTransit','receiveReturn']},
 {title:'Refund processing',steps:['proposeRefund','settleRefund']}
];
export function intelligence(s:Snapshot, threshold=2){
 if(s.domain.run!==s.run||s.knowledge.run!==s.run)throw new Error('inconsistent_run');
 if(!Number.isSafeInteger(threshold)||threshold<2)throw new Error('recurrence_threshold_must_be_at_least_two');
 const own=(id?:string)=>!!id&&id.startsWith(s.run+'-TASK-');
 const tasks=unique(s.tasks.filter(t=>own(t.id)),t=>t.id);
 const taskMap=new Map(tasks.map(t=>[t.id,t]));
 const orders=unique(s.domain.orders.filter(o=>o.id.startsWith(s.run+'-')),o=>o.id);
 const orderMap=new Map(orders.map(o=>[o.id,o]));
 const events=unique(s.events.filter(e=>e.scope===s.scope&&(!e.task||own(e.task))),e=>e.sequence);
 // One stage has one recorded completion, regardless of repeated log observations.
 const completions=unique(events.filter(e=>e.type==='StageCompleted'&&e.actor&&e.step&&capable(e.actor,e.step)&&taskMap.get(e.task!)?.stages.some(stage=>stage.owner===e.actor&&stage.step===e.step)),e=>`${e.task}:${e.actor}:${e.step}`);
 const transfers=unique(handoffs({...s,tasks,events}),e=>`${e.task}:${e.actor}:${e.receiver}:${e.step}`);
 const uses=unique(s.knowledge.uses.filter(u=>own(u.task)),u=>u.id);
 const history=unique(s.knowledge.history.filter(h=>!h.task||own(h.task)),h=>h.id);
 // Knowledge events omit the stage: identical task/note/employee tuples can be different successful stages.
 const applied=history.filter(h=>h.type==='ProcedureUsed'&&h.outcome==='existing_domain_stage_completed');
 const published=unique(employees.flatMap(e=>available(s.knowledge,e.id)),n=>n.id);
 const lessons=published.filter(n=>!library.some(l=>l.id===n.id));
 const laterUses=applied.filter(h=>{
  const p=s.knowledge.proposals.find(p=>p.id===h.note&&p.version===h.version&&lessons.some(n=>n.id===p.id));
  return p?.published!==undefined&&h.wall>=p.published&&!p.evidence.some(e=>e.task===h.task);
 });
 const team=employees.map(e=>{
  const view=employeeView(s,e.id);
  const blocked=tasks.filter(t=>['Waiting','Escalated'].includes(t.status)&&(t.stages[t.stage]??t.stages.at(-1))?.owner===e.id);
  const waits=blocked.map(t=>{const ev=events.findLast(v=>v.task===t.id&&['Waiting','Escalated'].includes(v.type));return {task:t.id,reason:t.reason,age:ev&&ev.active<=s.active?s.active-ev.active:null};});
  return {...view,responsibilities:responsibilities[e.id],completedStages:completions.filter(v=>v.actor===e.id),handoffs:transfers.filter(v=>v.actor===e.id||v.receiver===e.id),retrievals:uses.filter(u=>u.employee===e.id),applied:applied.filter(h=>h.employee===e.id),waits};
 });
 const workflow=groups.map(g=>({...g,completed:completions.filter(e=>g.steps.includes(e.step!)),current:tasks.filter(t=>!['Completed','Rejected'].includes(t.status)&&g.steps.includes(t.stages[t.stage]?.step)),blocked:tasks.filter(t=>['Waiting','Escalated'].includes(t.status)&&g.steps.includes((t.stages[t.stage]??t.stages.at(-1))?.step))}));
 type Evidence={key:string;task?:string;order?:string;event?:number;reason:string};
 const definitions=[
  {id:'delivery',title:'Failed delivery / return paths',workflow:'Fulfillment & returns',owner:'wellness:fulfillment',suggestion:'Review recorded delivery exceptions and the existing return procedure.'},
  {id:'cod',title:'COD reconciliation handovers',workflow:'Payment & COD',owner:'wellness:finance',suggestion:'Inspect collection, remittance and reconciliation separately. A handover is not a discrepancy.'},
  {id:'address',title:'Incomplete delivery addresses',workflow:'Order processing',owner:'wellness:orders',suggestion:'Review address completeness before confirmation.'},
  {id:'stock',title:'Insufficient unexpired stock',workflow:'Inventory & expiry',owner:'wellness:inventory',suggestion:'Review available unexpired units; do not release held stock.'},
  {id:'expiry',title:'Missing or expired stock holds',workflow:'Inventory & expiry',owner:'wellness:inventory',suggestion:'Check allocation and lot expiry evidence; this combined reason alone does not prove expired stock.'},
  {id:'validation',title:'Order validation / claim holds',workflow:'Quality review',owner:'wellness:quality',suggestion:'Review rejected wording or validation evidence; do not weaken safeguards.'},
  {id:'refund',title:'Refund exceptions',workflow:'Refund processing',owner:'wellness:finance',suggestion:'Review captured funds, prior refunds and exact record versions.'},
  {id:'escalation',title:'Unresolved escalations',workflow:'Coordination & reporting',owner:'wellness:ceo',suggestion:'Inspect the linked blocker and accountable stage before proposing action.'}
 ] as const;
 const evidence=new Map<string,Map<string,Evidence>>(definitions.map(d=>[d.id,new Map()]));
 const add=(category:string,t:typeof tasks[number]|undefined,reason:string,event?:number,order?:string)=>{const o=order??t?.order;const key=o&&orderMap.has(o)?o:t?.root&&own(t.root)?t.root:t?.id;if(key)evidence.get(category)?.set(key,{key,task:t?.id,order:o&&orderMap.has(o)?o:undefined,event,reason});};
 for(const o of orders){
  const t=tasks.find(t=>t.order===o.id);
  if(['DeliveryFailed','ReturnInTransit','Returned'].includes(o.shipment))add('delivery',t,o.shipment,undefined,o.id);
  if(o.payment==='PaymentException')add('cod',o.method==='COD'?t:undefined,'PaymentException',undefined,o.method==='COD'?o.id:undefined);
  if(o.holds.includes('unsupported_health_claim'))add('validation',t,'unsupported_health_claim',undefined,o.id);
 }
 for(const t of tasks){
  const observed=events.filter(e=>e.task===t.id&&['Waiting','Escalated','ReviewDecided','FollowupQueued'].includes(e.type));
  const reasons=[...(t.reason?[{reason:t.reason,sequence:undefined}]:[]),...observed];
  for(const e of reasons){const r=e.reason??'';
   if(r==='codReconcile'||r==='cod_reconciliation_pending')add('cod',t,r,e.sequence);
   if(r==='return'||r==='return_review_pending')add('delivery',t,r,e.sequence);
   if(r==='incomplete_address')add('address',t,r,e.sequence);
   if(r==='insufficient_unexpired_stock')add('stock',t,r,e.sequence);
   if(r==='stock_missing_or_expired')add('expiry',t,r,e.sequence);
   if(['unsupported_health_claim','invalid_integer','invalid_lines','duplicate_order','unknown_sku'].includes(r))add('validation',t,r,e.sequence);
   if(['refund_limit','refund_not_eligible','refund_pending'].includes(r))add('refund',t,r,e.sequence);
  }
  if(t.status==='Escalated')add('escalation',t,t.reason??'No reason recorded');
 }
 const recurring=definitions.map(d=>({...d,evidence:[...evidence.get(d.id)!.values()]})).filter(d=>d.evidence.length>=threshold);
 const pending=orders.filter(o=>!['Completed','Cancelled','ReviewRejected'].includes(o.status));
 const captured=orders.reduce((n,o)=>n+o.captured,0),refunded=orders.reduce((n,o)=>n+o.refunded,0);
 const kpi={orders:orders.length,completed:orders.filter(o=>o.status==='Completed').length,delivered:orders.filter(o=>o.shipment==='Delivered').length,pending:pending.length,captured,refunded,net:captured-refunded,
  online:orders.filter(o=>o.channel!=='WalkIn').length,walkIn:orders.filter(o=>o.channel==='WalkIn').length,
  tasksCompleted:s.counters.completed,pendingReviews:s.counters.awaitingPreparation+s.counters.awaitingReview,escalated:tasks.filter(t=>t.status==='Escalated').length,
  cod:orders.filter(o=>o.method==='COD').length,codReconciled:orders.filter(o=>o.method==='COD'&&o.payment==='Reconciled').length,
  searches:s.knowledge.totalSearches,retrieved:s.knowledge.totalUses,procedureUsed:applied.length};
 const brief={observations:[`${kpi.orders} orders: ${kpi.completed} completed, ${kpi.delivered} delivered shipments and ${kpi.pending} pending. These are distinct measures.`,`${kpi.tasksCompleted} tasks completed across the current run; ${kpi.pendingReviews} reviews pending preparation or review.`,`${kpi.codReconciled} of ${kpi.cod} COD orders are reconciled; delivery alone does not establish payment.`,`${kpi.escalated} current escalations; ${recurring.length} recurring patterns meet the ${threshold}-record threshold.`,`${published.length} published procedures/lessons available; ${applied.length} retained successful procedure uses.`],suggestions:[...(recurring.length?recurring.map(r=>r.suggestion):['Continue observing; insufficient matching evidence for a recurring issue.']),...(s.generationPause?['Review the recorded intake capacity hold before continuing.']:[]),'Inspect evidence in the existing task, order and knowledge views. Proposed lessons require separate explicit review and publication.']};
 return {run:s.run,kpi,orders,events,team,workflow,recurring,threshold,published,lessons,applied,laterUses,proposals:s.knowledge.proposals,
  history:{eventsPruned:(events[0]?.sequence??1)>1,tasksPruned:s.counters.tasks>tasks.length,knowledgePruned:(history[0]?.id??1)>1,retainedEvents:events.length,retainedTasks:tasks.length},brief};
}
