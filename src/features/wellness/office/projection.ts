import type { Snapshot } from '../runtime.ts';
import { employees, capable, type EmployeeId } from '../employees.ts';
export type Pose = 'Idle'|'Working'|'Collaborating'|'Reviewing'|'Waiting'|'Completed'|'Escalated';
export function officePeople(s: Snapshot) {
 return employees.map(profile => {
 const e = s.employees.find(e=>e.id===profile.id)!;
 const task = s.tasks.find(t=>t.id===e.task && t.stages[t.stage]?.owner===e.id && capable(e.id,t.stages[t.stage].step));
 const blocked = s.tasks.find(t=>['Waiting','Escalated'].includes(t.status) && (t.stages[t.stage]??t.stages.at(-1))?.owner===e.id);
 const review = task && s.reviews.some(r=>r.task===task.id && r.status==='AwaitingReview' && (!task.order || r.version===s.domain.orders.find(o=>o.id===task.order)?.version));
 const pose:Pose=e.onBreak?'Waiting':task?(review?'Reviewing':task.status==='AwaitingReview'?'Waiting':'Working'):blocked?.status==='Escalated'?'Escalated':blocked?'Waiting':'Idle';
 return {id:profile.id,name:profile.name,pose,task:task??blocked,onBreak:e.onBreak};
 });
}
/** A visual cursor only. Mounts seed history; no business event is ever written. */
export class OfficeCursor {
 run=''; sequence=0;
 consume(s:Snapshot,wall:number,enabled=true) {
 const latest=s.events.at(-1)?.sequence??0;
 if(this.run!==s.run){this.run=s.run;this.sequence=latest;return [];}
 const fresh=s.events.filter(e=>e.sequence>this.sequence);this.sequence=latest;
 if(!enabled||s.pause)return [];
 return fresh.filter(e=>wall>=e.wall&&wall-e.wall<2500).filter(e=>{
 if(e.type==='StageCompleted')return !!e.actor && !!e.step && capable(e.actor,e.step) && !s.employees.find(p=>p.id===e.actor)?.onBreak && !!s.tasks.find(t=>t.id===e.task)?.stages.some((stage,i)=>i<s.tasks.find(t=>t.id===e.task)!.stage&&stage.owner===e.actor&&stage.step===e.step);
 if(e.type!=='HandoverRecorded'||!e.actor||!e.receiver||e.actor===e.receiver)return false;
 const t=s.tasks.find(t=>t.id===e.task);
 return !!t?.stages.some((stage,i)=>i<t.stage&&stage.owner===e.actor&&stage.step===e.step&&t.stages[i+1]?.owner===e.receiver&&capable(stage.owner,stage.step)&&capable(t.stages[i+1].owner,t.stages[i+1].step)) && [e.actor,e.receiver].every(id=>!s.employees.find(p=>p.id===id)?.onBreak);
 });
 }
}
export const indexOf=(id:EmployeeId)=>employees.findIndex(e=>e.id===id);
/** Transient evidence acknowledgement never overwrites the coordinator's base state. */
export function visualPose(base:Pose,until:number,meeting:boolean,now:number):Pose {
 return until>now ? meeting?'Collaborating':'Completed' : base;
}
