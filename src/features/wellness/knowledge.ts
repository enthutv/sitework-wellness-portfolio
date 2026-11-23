import { library, type LibraryNote } from './knowledge-library.ts';
import { employees, capable, type EmployeeId, type Capability } from './employees.ts';
import type { Task, Event } from './coordinator.ts';
export const knowledgeLimits={uses:200,history:300,proposals:40,published:20,commands:200} as const;
export type KnowledgeStatus='Proposed'|'Awaiting Review'|'Approved'|'Rejected'|'Published';
export interface Evidence {run:string;task:string;order?:string;sequence:number;type:string;reason:string;wall:number;}
export interface Proposal { id:string;version:number;title:string;category:string;body:string;steps:Capability[];roles:EmployeeId[];status:KnowledgeStatus;evidence:Evidence[];created:number;reviewed?:number;reviewer?:EmployeeId;decision?:'Approved'|'Rejected';comment?:string;binding?:string;published?:number; }
export interface Use { id:string;employee:EmployeeId;task:string;order?:string;step:Capability;note:string;version:number;wall:number;kind:'library'|'lesson'; }
export interface KnowledgeEvent {id:number;type:string;wall:number;employee?:EmployeeId;proposal?:string;task?:string;note?:string;version?:number;outcome?:string;}
export interface KnowledgeSnapshot {run:string;proposals:Proposal[];uses:Use[];history:KnowledgeEvent[];totalUses:number;totalSearches:number;capacity?:string;priorRuns?:string[];}
export type KnowledgeCommand={key:string;run:string;id:string;version:number;actor:EmployeeId;action:'submit'|'approve'|'reject'|'publish';comment?:string;};
export class KnowledgeError extends Error {}
export const canRead=(role:EmployeeId,n:Pick<LibraryNote,'roles'>)=>employees.some(e=>e.id===role)&&n.roles.includes(role);
export const binding=(p:Proposal)=>JSON.stringify([p.id,p.version,p.title,p.body,p.category,p.steps,p.roles,p.evidence]);
const readable=(n:LibraryNote,role:EmployeeId,step?:Capability)=>canRead(role,n)&&(!step||n.steps.includes(step));
export function available(k:KnowledgeSnapshot,role:EmployeeId,query='',step?:Capability):LibraryNote[]{
 const lessons=k.proposals.filter(p=>p.status==='Published'&&p.decision==='Approved'&&p.binding===binding(p)).map(p=>({id:p.id,title:p.title,category:p.category,roles:p.roles,steps:p.steps,body:p.body,source:p.id,version:p.version,status:'Published' as const,approval:'explicit_run_review' as const}));
 const words=query.trim().toLowerCase().split(/\s+/).filter(Boolean);
 return [...lessons,...library].filter(n=>readable(n,role,step)&&words.every(w=>`${n.title} ${n.category} ${n.body}`.toLowerCase().includes(w))).map(n=>structuredClone(n));
}
// Fixed observational lesson templates. No free-form policy editing or executable guidance.
const topics:Record<string,{title:string;body:string;roles:EmployeeId[];steps:Capability[]}>= {
 unsupported_health_claim:{title:'Repeat claim holds: check wording before order review',body:'Recurring fictional claim rejections suggest checking product wording during inquiry. Keep the existing unsupported-claim rejection guard. This observation is not health evidence or a rule change.',roles:['wellness:sales','wellness:quality'],steps:['inquiry','orderReview']},
 insufficient_unexpired_stock:{title:'Repeat stock waits: surface availability early',body:'Repeated fictional reservation failures suggest consulting the availability view before promising fulfillment. Keep all reservation and expiry guards; this lesson cannot allocate or replenish stock.',roles:['wellness:inventory','wellness:orders'],steps:['reserve','create']},
 return_review_pending:{title:'Repeat delivery exceptions: retain return context',body:'Repeated fictional failed-delivery paths suggest keeping the shipment reference with return review. Continue the existing physical-return, quarantine and refund checks; never infer a successful sale.',roles:['wellness:fulfillment','wellness:quality'],steps:['deliver','returnReview']},
 cod_reconciliation_pending:{title:'Repeat COD handovers: keep reconciliation distinct',body:'Repeated fictional COD handovers suggest keeping collection and remittance references together for Finance. Delivery alone is not payment. The existing reconciliation checks still decide completion.',roles:['wellness:finance','wellness:orders'],steps:['reconcile','complete']},
};
const problem=(e:Event)=>['ReviewDecided','Waiting'].includes(e.type)?e.reason:e.type==='FollowupQueued'?(e.reason==='return'?'return_review_pending':e.reason==='codReconcile'?'cod_reconciliation_pending':undefined):undefined;
export interface KnowledgeCheckpoint {
 state: KnowledgeSnapshot;
 sequence: number;
 eventCursor: number;
 receipts: [string, string][];
}
export class WellnessKnowledge {
 private state:KnowledgeSnapshot; private sequence=0; private eventCursor=0; private receipts=new Map<string,string>();
 constructor(run:string){this.state={run,proposals:[],uses:[],history:[],totalUses:0,totalSearches:0};}
 checkpoint(): KnowledgeCheckpoint {return structuredClone({state:this.state,sequence:this.sequence,eventCursor:this.eventCursor,receipts:[...this.receipts]});}
 restore(saved: KnowledgeCheckpoint) {
  const copy=structuredClone(saved);
  this.state=copy.state;
  this.sequence=copy.sequence;
  this.eventCursor=copy.eventCursor;
  this.receipts=new Map(copy.receipts);
 }
 startCycle(run:string) {
  const priorRuns=[...new Set(this.state.proposals.flatMap(p=>p.evidence.map(e=>e.run)))];
  this.state={...this.state,run,priorRuns,uses:[],totalUses:0,totalSearches:0,
   history:this.state.history.filter(event=>event.proposal!==undefined)};
  this.eventCursor=0;
 }
 snapshot(){return structuredClone(this.state);}
 private log(type:string,wall:number,fields:Partial<KnowledgeEvent>={}){this.state.history.push({...fields,id:++this.sequence,type,wall});this.state.history=this.state.history.slice(-knowledgeLimits.history);}
 use(task:Task,step:Capability,role:EmployeeId,wall:number){
  if(!task.id.startsWith(this.state.run+'-TASK-')||!capable(role,step)||task.stages[task.stage]?.owner!==role||task.stages[task.stage]?.step!==step)return;
  const id=`${task.id}:${task.stage}`; if(this.state.uses.some(u=>u.id===id))return;
  this.state.totalSearches++;const n=available(this.state,role,'',step)[0];this.log('KnowledgeSearch',wall,{employee:role,task:task.id,outcome:n?'matched':'no_match'});if(!n)return;
  this.state.uses.push({id,employee:role,task:task.id,order:task.order,step,note:n.id,version:n.version,wall,kind:n.id.startsWith('FIC-KB-')?'library':'lesson'});this.state.uses=this.state.uses.slice(-knowledgeLimits.uses);this.state.totalUses++;
  this.log('KnowledgeRetrieved',wall,{employee:role,task:task.id,note:n.id,version:n.version});
 }
 applied(task:Task,step:Capability,role:EmployeeId,wall:number){const u=this.state.uses.find(u=>u.id===`${task.id}:${task.stage}`&&u.employee===role&&u.step===step);if(u)this.log('ProcedureUsed',wall,{employee:role,task:task.id,note:u.note,version:u.version,outcome:'existing_domain_stage_completed'});}
 observe(events:Event[],tasks:Task[],wall:number){
  const fresh=events.filter(e=>e.sequence>this.eventCursor);this.eventCursor=Math.max(this.eventCursor,...events.map(e=>e.sequence));
  for(const e of fresh){
   const t=tasks.find(t=>t.id===e.task);const reason=problem(e);
   if(!reason||!topics[reason]||!t||!t.id.startsWith(this.state.run+'-TASK-'))continue;
   // A repeated issue needs two independently recorded task observations, not one duplicate event.
   const support=events.filter(v=>v.sequence<=e.sequence&&problem(v)===reason&&tasks.some(t=>t.id===v.task&&t.id.startsWith(this.state.run+'-TASK-')));
   const unique=[...new Map(support.map(v=>[v.task,v])).values()]; if(unique.length<2||this.state.proposals.some(p=>p.category===reason))continue;
   if(this.state.proposals.length>=knowledgeLimits.proposals){this.state.capacity='proposal_capacity';continue;}
   const topic=topics[reason],evidence=unique.slice(-3).map(v=>({run:this.state.run,task:v.task!,order:tasks.find(t=>t.id===v.task)?.order,sequence:v.sequence,type:v.type,reason:v.reason!,wall:v.wall}));
   const p:Proposal={id:`${this.state.run}-LESSON-${this.state.proposals.length+1}`,version:1,title:topic.title,category:reason,body:`# ${topic.title}\n\nFictional current-run observation, not an authoritative policy.\n\n${topic.body}`,roles:[...topic.roles,'wellness:ceo'],steps:[...topic.steps,'report'],status:'Proposed',evidence,created:wall};
   this.state.proposals.push(p);this.log('LessonProposed',wall,{proposal:p.id,task:t.id,outcome:'two_or_more_recorded_tasks'});
  }
 }
 command(c:KnowledgeCommand,wall:number){
  const fail=(why:string):never=>{this.log('PermissionOrTransitionDenied',wall,{employee:c.actor,proposal:c.id,outcome:why});throw new KnowledgeError(why);};
  if(c.run!==this.state.run)return fail('wrong_run');
  if(!c.key||c.key.length>160)return fail('invalid_command_key');
  const signature=JSON.stringify(c),old=this.receipts.get(c.key);if(old){if(old!==signature)return fail('command_key_conflict');return;}
  if(this.receipts.size>=knowledgeLimits.commands)return fail('command_capacity');
  const p=this.state.proposals.find(p=>p.id===c.id);if(!p)return fail('proposal_missing');if(c.version!==p.version)return fail('stale_version');
  if(c.comment&&(c.comment.length>500||/[<>]|https?:|\b(?:sk-|Bearer )/i.test(c.comment)))return fail('invalid_comment');
  if(c.actor!=='wellness:quality')return fail('knowledge_governance_permission_required');
  if(c.action==='submit'){if(p.status!=='Proposed')return fail('invalid_transition');p.status='Awaiting Review';}
  else if(c.action==='approve'||c.action==='reject'){
   if(p.status!=='Awaiting Review')return fail('decision_already_recorded_or_not_ready');
   if(new Set(p.evidence.map(e=>e.task)).size<2||p.evidence.some(e=>e.run!==p.evidence[0].run || !p.id.startsWith(e.run+'-LESSON-') || (e.run!==this.state.run&&!this.state.priorRuns?.includes(e.run))))return fail('evidence_invalid');
   p.status=c.action==='approve'?'Approved':'Rejected';p.decision=p.status;p.reviewed=wall;p.reviewer=c.actor;p.comment=c.comment;p.binding=binding(p);
  }else if(c.action==='publish'){
   if(p.status!=='Approved'||p.decision!=='Approved'||p.binding!==binding(p))return fail('approval_binding_mismatch');
   if(this.state.proposals.filter(p=>p.status==='Published').length>=knowledgeLimits.published)return fail('published_capacity');p.status='Published';p.published=wall;
  }else return fail('invalid_action');
  this.receipts.set(c.key,signature);this.log(`Knowledge${c.action==='submit'?'ReviewRequested':c.action==='publish'?'Published':'Decision'}`,wall,{employee:c.actor,proposal:p.id,outcome:p.status});
 }
}
