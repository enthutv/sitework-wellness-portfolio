/** Rendering resources only; no business clock, storage or scheduler. */
export interface RenderHost {
 hidden():boolean;
 listenVisibility(callback:()=>void):()=>void;
 listenMotion(callback:()=>void):()=>void;
 observeSize(callback:()=>void):()=>void;
}
export interface RenderResources { sleep():void;wake():void;reset():void;resize():void;destroy():void }
export function bindRendering(host:RenderHost,view:RenderResources){
 let dead=false;
 const visibility=()=>{if(dead)return;view.reset();if(host.hidden())view.sleep();else view.wake();};
 const clean=[host.listenVisibility(visibility),host.listenMotion(()=>{if(!dead)view.reset();}),host.observeSize(()=>{if(!dead)view.resize();})];
 if(host.hidden())view.sleep();
 return()=>{if(dead)return;dead=true;clean.forEach(remove=>remove());view.destroy();};
}
