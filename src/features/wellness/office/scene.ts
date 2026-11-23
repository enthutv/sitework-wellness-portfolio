import * as Phaser from 'phaser';
import {bindRendering} from './lifecycle';
import type {Snapshot} from '../runtime';
import {employees,type EmployeeId} from '../employees';
import {OfficeCursor,officePeople,indexOf,visualPose,type Pose} from './projection';
export interface OfficeView {sync(s:Snapshot,wall:number):void;selectEmployee(id:EmployeeId):void;destroy():void}
const colors=[0x366951,0x826885,0xbe8657,0x4e7797,0x74814c,0x92745e,0x5c8290,0xa76a73];
const home=(i:number)=>({x:125+(i%4)*235,y:i<4?165:480});
export function mountOffice(host:HTMLElement,select:(id:EmployeeId)=>void):OfficeView{
 let snapshot:Snapshot|null=null,wall=0,ready=false,dead=false,selected:EmployeeId='wellness:ceo';const cursor=new OfficeCursor();
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 const people:{body:Phaser.GameObjects.Container;marker:Phaser.GameObjects.Rectangle;label:Phaser.GameObjects.Text;pose:Pose;until:number;meeting:boolean;evidenceTask?:string;route:{x:number;y:number}[]}[]=[];
 class Office extends Phaser.Scene {
 create(){
 const g=this.add.graphics();g.fillStyle(0xe9eee7).fillRect(0,0,1000,600);
 g.fillStyle(0x486351).fillRect(0,0,1000,18);g.fillStyle(0xc9d9ce).fillRect(0,18,1000,9);
 for(let x=270;x<980;x+=230){g.fillStyle(0xa6c6bd).fillRect(x,32,100,24);g.fillStyle(0xe8f4ed).fillRect(x+4,35,42,18);g.fillRect(x+52,35,44,18);}
 for(let y=30;y<600;y+=30){g.lineStyle(1,0xdde5da).lineBetween(0,y,1000,y);}
 g.fillStyle(0xd5e1d7).fillRect(20,25,215,190);g.fillStyle(0xdbe4db).fillRoundedRect(350,240,290,100,16);
 g.fillStyle(0xa47e5b).fillRoundedRect(410,265,170,45,8);g.fillStyle(0x8aab92).fillRect(800,265,145,40);
 this.add.text(30,35,'EXECUTIVE',{fontSize:'12px',color:'#3b5747'});this.add.text(395,245,'COLLABORATION',{fontSize:'12px',color:'#3b5747'});this.add.text(810,245,'REVIEW DESK',{fontSize:'12px',color:'#3b5747'});
 for(const x of [35,965]){g.fillStyle(0x927a60).fillRect(x-8,310,16,18);g.fillStyle(0x527c58).fillRect(x-15,286,30,25);g.fillStyle(0x719b6a).fillRect(x-8,276,16,26);}
 g.fillStyle(0xf4f0dd).fillRect(817,273,35,22);g.lineStyle(2,0x9cae9b).lineBetween(822,280,846,280).lineBetween(822,286,842,286);
 employees.forEach((e,i)=>{const p=home(i);g.fillStyle(0xc7cfc3).fillRoundedRect(p.x-67,p.y-60,140,37,5);g.fillStyle(0x68756c).fillRoundedRect(p.x-18,p.y-5,36,35,6);g.fillStyle(0xab8d6c).fillRoundedRect(p.x-70,p.y-65,140,35,5);g.fillStyle(0x354c48).fillRect(p.x-22,p.y-82,44,27);g.fillStyle(0x8ab6aa).fillRect(p.x-18,p.y-78,36,19);g.fillStyle(0xe6e6d4).fillRect(p.x-24,p.y-47,48,9);g.fillStyle(0x789c8e).fillRect(p.x-20,p.y-44,40,2);
 const parts=[this.add.rectangle(0,4,23,26,colors[i]),this.add.rectangle(0,-16,18,18,0xe1b997),this.add.rectangle(0,-25,20,7,0x414540),this.add.rectangle(-7,22,8,13,0x354b49),this.add.rectangle(7,22,8,13,0x354b49),this.add.rectangle(0,2,5,8,0xf1eee4),this.add.rectangle(-15,7,7,17,0xe1b997),this.add.rectangle(15,7,7,17,0xe1b997),this.add.rectangle(-4,-17,2,2,0x343c35),this.add.rectangle(4,-17,2,2,0x343c35),this.add.rectangle(20,-24,8,8,0x9caf9d),this.add.rectangle(17,6,11,17,0xf4f0dd).setVisible(false)];
 const marker=this.add.rectangle(p.x,p.y,48,72,0x6f967a,.08).setStrokeStyle(1,0x9cac9a);
 const body=this.add.container(p.x,p.y,parts).setSize(50,65).setInteractive().on('pointerdown',()=>select(e.id));
 const label=this.add.text(p.x,p.y+45,e.name.replace(' & ',' / ')+'\nIdle',{fontSize:'11px',color:'#29463a',align:'center'}).setOrigin(.5,0);
 people.push({body,marker,label,pose:'Idle',until:0,meeting:false,route:[]});});
 ready=true;resize();reconcile();
 }
 update(_time:number,delta:number){if(!snapshot||snapshot.pause||document.hidden||!ready)return;const now=performance.now();people.forEach((p,i)=>{
 if(p.until && now>p.until){p.until=0;p.meeting=false;setRoute(i,home(i));}
 if(reduced.matches)return;
 const target=p.route[0];if(target){const dx=target.x-p.body.x,dy=target.y-p.body.y,d=Math.hypot(dx,dy),step=Math.min(delta,50)*.22;if(d<=step){p.body.setPosition(target.x,target.y);p.route.shift();}else p.body.setPosition(p.body.x+dx/d*step,p.body.y+dy/d*step);}
 const limbs=p.body.list as Phaser.GameObjects.Rectangle[];
 limbs[3].y=22+(p.route.length?Math.sin(_time/90)*4:0);limbs[4].y=22-(p.route.length?Math.sin(_time/90)*4:0);
 limbs[6].y=7+(p.pose==='Working'&&!p.route.length?Math.sin(_time/90)*3:0);limbs[7].y=7-(p.pose==='Working'&&!p.route.length?Math.sin(_time/90)*3:0);
 limbs[10].setFillStyle(p.until?0x78a767:p.pose==='Escalated'?0xb76b66:p.pose==='Reviewing'?0xc6a461:p.pose==='Waiting'?0xc3af80:0x9caf9d);
 p.body.setAngle(p.route.length?Math.sin(_time/90)*3:p.pose==='Working'?Math.sin(_time/130)*1.4:0);
 paint(i,now);
 });}
 }
 // All routes use the open middle aisle, never diagonal paths through desks.
 function setRoute(i:number,target:{x:number;y:number}){const p=people[i];if(reduced.matches){p.body.setPosition(target.x,target.y);p.route=[];return;}const side=home(i).x+85;p.route=[{x:side,y:p.body.y},{x:side,y:385},{x:target.x+85,y:385},{x:target.x+85,y:target.y},{...target}];}
 function paint(i:number,now=performance.now()){
 const p=people[i],chosen=employees[i].id===selected,pose=visualPose(p.pose,p.until,p.meeting,now),active=['Working','Reviewing','Collaborating'].includes(pose);
 p.marker.setPosition(p.body.x,p.body.y).setStrokeStyle(chosen?3:active?2:1,chosen?0x2e624b:pose==='Collaborating'?0xb08e54:active?0x537c91:0xa9b6a5).setFillStyle(active?0x87adba:0x92a38e,active?.16:.04);
 p.label.setText(`${chosen?'▶ ':''}${employees[i].name}\n${pose==='Completed'?'✓ Completed':pose}`).setColor(chosen?'#254f3b':active?'#315d72':'#52634d');
 }
 function reconcile(){if(!ready||!snapshot)return;const base=officePeople(snapshot);const events=cursor.consume(snapshot,wall,!document.hidden&&!reduced.matches);
 base.forEach((b,i)=>{const p=people[i];p.pose=b.pose;(p.body.list[11] as Phaser.GameObjects.Rectangle).setVisible(b.pose==='Reviewing');if(p.meeting&&p.evidenceTask&&b.task&&b.task.id!==p.evidenceTask){p.until=0;p.meeting=false;setRoute(i,home(i));}if(b.onBreak||snapshot?.pause||document.hidden){p.until=0;p.meeting=false;p.route=[];p.body.setAngle(0).setPosition(home(i).x,home(i).y);}paint(i);});
 for(const e of events){if(e.type==='HandoverRecorded'&&e.actor&&e.receiver){if(people.some(p=>p.meeting))continue;const ids=[e.actor,e.receiver];if(ids.some(id=>base[indexOf(id)].task?.id && base[indexOf(id)].task?.id!==e.task))continue;ids.forEach((id,j)=>{const i=indexOf(id),p=people[i];p.meeting=true;p.evidenceTask=e.task;p.until=performance.now()+7000;setRoute(i,{x:440+j*100,y:355});});}else if(e.actor){const p=people[indexOf(e.actor)];if(p&&!p.meeting&&!base[indexOf(e.actor)].onBreak&&!['Waiting','Escalated'].includes(p.pose)){p.until=performance.now()+650;}}}
 }
 const game=new Phaser.Game({type:Phaser.CANVAS,parent:host,width:1000,height:600,backgroundColor:'#e9eee7',pixelArt:true,antialias:false,audio:{noAudio:true},input:{keyboard:false,mouse:{preventDefaultWheel:false},touch:{capture:false}},fps:{target:30},scene:Office,scale:{mode:Phaser.Scale.FIT,autoCenter:Phaser.Scale.CENTER_BOTH}});
 function resize(){if(!dead)game.scale.refresh();}
 function reset(){if(snapshot)cursor.consume(snapshot,Date.now(),false);people.forEach((p,i)=>{p.until=0;p.meeting=false;p.route=[];p.body.setAngle(0).setPosition(home(i).x,home(i).y);paint(i);});}
 const unbind=bindRendering({hidden:()=>document.hidden,
 listenVisibility(cb){document.addEventListener('visibilitychange',cb);return()=>document.removeEventListener('visibilitychange',cb);},
 listenMotion(cb){reduced.addEventListener('change',cb);return()=>reduced.removeEventListener('change',cb);},
 observeSize(cb){const observer=new ResizeObserver(cb);observer.observe(host);return()=>observer.disconnect();}
 },{sleep:()=>game.loop.sleep(),wake:()=>game.loop.wake(),reset,resize,destroy(){game.destroy(true);game.loop.wake();}});
 return {sync(s,w){const changed=snapshot?.run!==s.run;snapshot=s;wall=w;if(changed){people.forEach((p,i)=>{p.until=0;p.meeting=false;p.route=[];p.body.setPosition(home(i).x,home(i).y);});}reconcile();},selectEmployee(id){selected=id;if(ready)people.forEach((_,i)=>paint(i));},destroy(){if(dead)return;dead=true;unbind();}};
}
