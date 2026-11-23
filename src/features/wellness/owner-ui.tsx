'use client';
import {useEffect, useState, useRef, type FormEvent} from 'react';
import {useWellness} from './provider';
import {createApprovalFeedback,noticeDuration,type DecisionNotice} from './approval-feedback';
import {DecisionToast} from './decision-toast';
import {exportBusinessCheckpoint} from './checkpoint-export';
import {accountKey,sessionKey,createOwner,parseAccount,loginOwner,currentOwner,logoutOwner,
    type OwnerAccount,type OwnerSession} from './owner-access';
import {approvalCard,shortApprovalReference,approvalCycle,approvalDecisionLabel} from './approval-presentation';
import type {OwnerRequest} from './coordinator';
import type {Snapshot} from './runtime';
import {recordedTime,roleName} from './workflow';
import {taskDescription} from './public-presentation';

export function OwnerApprovals() {
    const {snapshot,wall,storageStatus,ownerDecision} = useWellness();
    const snapshotRef=useRef(snapshot);snapshotRef.current=snapshot;
    const [notice,setNotice]=useState<DecisionNotice|null>(null);
    const feedback=useRef<ReturnType<typeof createApprovalFeedback>|null>(null);
    if(!feedback.current)feedback.current=createApprovalFeedback(setNotice);
    useEffect(()=>{if(!notice)return;const timer=window.setTimeout(()=>setNotice(null),noticeDuration);return()=>window.clearTimeout(timer);},[notice]);
    const [account,setAccount] = useState<OwnerAccount|null>(null);
    const [session,setSession] = useState<OwnerSession|null>(null);
    const [ready,setReady] = useState(false);
    const [username,setUsername] = useState('');
    const [password,setPassword] = useState('');
    const [confirm,setConfirm] = useState('');
    const [error,setError] = useState('');
    const [busy,setBusy] = useState(false);
    const [locked,setLocked] = useState(false);
    const [shown,setShown] = useState(6);
    const [historyShown,setHistoryShown] = useState(8);
    const [workflowShown,setWorkflowShown] = useState(8);
    const [rejection,setRejection] = useState<string|null>(null);
    const [reason,setReason] = useState('');
    const [target,setTarget] = useState('');
    const [exporting,setExporting] = useState(false);
    const [exportMessage,setExportMessage] = useState('');
    async function downloadCheckpoint() {
        setExporting(true);setExportMessage('');
        try {
            const result=await exportBusinessCheckpoint();
            const url=URL.createObjectURL(new Blob([result.json],{type:'application/json'}));
            const link=document.createElement('a');link.href=url;link.download=result.filename;
            link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
            setExportMessage(`Checkpoint revision ${result.record.revision} validated. Download requested; confirm the file was saved.`);
        } catch {setExportMessage('The saved business checkpoint could not be exported safely. No saved data was changed.');}
        finally {setExporting(false);}
    }
    useEffect(()=>{const read=()=>{try{setTarget(decodeURIComponent(window.location.hash.slice(1)));}catch{setTarget('');}};read();window.addEventListener('hashchange',read);return()=>window.removeEventListener('hashchange',read);},[]);
    useEffect(() => {
        try {
            const a = parseAccount(localStorage.getItem(accountKey));
            setAccount(a); setSession(currentOwner(sessionStorage.getItem(sessionKey),a,Date.now()));
        } catch { setLocked(true); setError('Local owner access is unavailable. Keep your saved data and check browser storage permissions.'); }
        setReady(true);
    }, []);
    const active = session && session.expires > (wall || Date.now()) ? session : null;
    useEffect(() => { if (session && session.expires <= wall) { logoutOwner(sessionStorage); setSession(null); } }, [wall,session]);
    async function signIn(e: FormEvent) {
        e.preventDefault(); setBusy(true); setError('');
        try {
            let a = account;
            if (!a) {
                if (password !== confirm) throw Error('The passwords do not match.');
                a = await createOwner(username,password);
                if (localStorage.getItem(accountKey)) throw Error('An owner account was created in another tab. Reload to sign in.');
                localStorage.setItem(accountKey,JSON.stringify(a)); setAccount(a);
            }
            const s = await loginOwner(a,username,password,Date.now());
            sessionStorage.setItem(sessionKey,JSON.stringify(s)); setSession(s);
            setPassword(''); setConfirm('');
        } catch (e) { setError(e instanceof Error ? e.message : 'Owner access is unavailable.'); }
        finally { setBusy(false); }
    }
    async function decide(id: string, decision: 'Approved'|'Rejected') {
        const r=snapshotRef.current?.ownerRequests?.find(r=>r.id===id);
        const key=`${r?.run??''}:${id}:${r?.version??''}`;
        const outcome=await feedback.current!.submit(key,decision,async()=>{
            setBusy(true);setError('');
            try {
                const a=parseAccount(localStorage.getItem(accountKey));
                const s=currentOwner(sessionStorage.getItem(sessionKey),a,Date.now());
                if(!s){setSession(null);throw Error('owner_session_required');}
                if(!r)throw Error('request_unavailable');
                await ownerDecision({id:r.id,run:r.run,version:r.version,decision,reviewer:s.username,...(decision==='Rejected'?{rejectionReason:reason}:{})});
            } finally {setBusy(false);}
        },()=>snapshotRef.current?.ownerRequests?.find(r=>r.id===id)?.status);
        if(outcome==='saved'||outcome==='recorded'){setRejection(null);setReason('');}
    }
    if (!ready) return <section className="w-panel">Preparing owner access…</section>;
    return <div className="w-owner">
        <DecisionToast notice={notice} onClose={()=>setNotice(null)}/>
        <section className="w-panel" id="owner-access"><p className="w-eyebrow">Sitework</p>
        <h2>Owner Access</h2>
        <p>Sign in to manage task approvals.</p>
        {active ? <div><p>Signed in as {active.username}</p><button onClick={()=>{logoutOwner(sessionStorage);setSession(null);}}>Logout</button></div> :
        <form onSubmit={signIn}><p>{account ? 'Sign in to review requests.' : 'Create your local owner account.'}</p>
        <label>Username<input autoComplete="username" value={username} onChange={e=>setUsername(e.target.value)} required maxLength={40}/></label>
        <label>Password<input type="password" autoComplete={account?'current-password':'new-password'} value={password} onChange={e=>setPassword(e.target.value)} required minLength={account?1:12} maxLength={200}/></label>
        {!account&&<label>Confirm password<input type="password" autoComplete="new-password" value={confirm} onChange={e=>setConfirm(e.target.value)} required maxLength={200}/></label>}
        <button disabled={busy||locked}>{account?'Sign In':'Create Account & Sign In'}</button></form>}
        {error&&<p role="alert">{error}</p>}
        {active&&<div className="w-checkpoint-export"><button type="button" disabled={exporting} onClick={()=>void downloadCheckpoint()}>Export Business Checkpoint</button><p>Download the saved business records for local verification. Login information is excluded.</p>{exportMessage&&<p role="status">{exportMessage}</p>}</div>}</section>
        <section className="w-panel"><h2>Human Approval Dashboard</h2>
        {!active&&<p>Sign in through Owner Access to record decisions.</p>}
        {storageStatus==='read-only'&&<p>Viewing saved requests. Use the active operations tab to record a decision.</p>}
        <div className="w-stats w-approval-stats">{['Pending','Approved','Rejected','Reviewed'].map(status=><div className="w-stat" key={status}><span>{status==='Pending'?'Pending Approvals':status==='Reviewed'?'Total Reviewed':status}</span><strong>{(snapshot?.ownerRequests??[]).filter(r=>status==='Reviewed'?r.status!=='Pending':r.status===status).length}</strong></div>)}</div>
        <p className="w-caption">Summary of the retained owner-review queue and decision history.</p>
        </section>
        <section aria-labelledby="pending-title"><h2 id="pending-title">Pending Approvals</h2>
        {snapshot&&(snapshot.ownerRequests??[]).filter(r=>r.status==='Pending').slice(0,Math.max(shown,(snapshot.ownerRequests??[]).filter(r=>r.status==='Pending').findIndex(r=>r.id===target)+1)).map(r=><BusinessApproval key={r.id} s={snapshot} request={r} wall={wall}>
            {active&&<div className="w-approval-actions"><button disabled={busy||storageStatus!=='ready'} onClick={()=>void decide(r.id,'Approved')}>Approve</button><button className="w-reject" disabled={busy||storageStatus!=='ready'} onClick={()=>{setRejection(rejection===r.id?null:r.id);setReason('');}}>Reject</button></div>}
            {active&&rejection===r.id&&<form onSubmit={e=>{e.preventDefault();void decide(r.id,'Rejected');}}><label>Rejection reason (optional)<textarea value={reason} onChange={e=>setReason(e.target.value)} maxLength={500}/></label><button disabled={busy||storageStatus!=='ready'}>Confirm Rejection</button></form>}
        </BusinessApproval>)}
        {!(snapshot?.ownerRequests??[]).some(r=>r.status==='Pending')&&<p className="w-panel">No pending approvals.</p>}
        {(snapshot?.ownerRequests??[]).filter(r=>r.status==='Pending').length>shown&&<button onClick={()=>setShown(shown+6)}>Show More Pending Approvals</button>}
        </section>
        <section className="w-panel"><h2>Approval History</h2>
        {snapshot&&(snapshot.ownerRequests??[]).filter(r=>r.status!=='Pending').slice().reverse().slice(0,Math.max(historyShown,(snapshot.ownerRequests??[]).filter(r=>r.status!=='Pending').slice().reverse().findIndex(r=>r.id===target)+1)).map(r=><article className="w-owner-request" id={r.id} key={r.id}>
            <h3>{approvalCard(snapshot,r,wall).title}</h3><p>{shortApprovalReference(r.task)} · {approvalCycle(r.run,[snapshot.run,...(snapshot.ownerRequests??[]).map(x=>x.run)])}</p>
            <p>{approvalDecisionLabel(r)}{r.source==='Owner'?` · ${r.reviewer}`:''} · {r.decided&&recordedTime(r.decided)}</p>
            {r.rejectionReason&&<p>Reason: {r.rejectionReason}</p>}
            <details><summary>View Details</summary><p>Requested by {roleName(r.employee)} · {recordedTime(r.created)}</p><p>Recorded decision for this request version. Current order records may have changed since the decision.</p><details><summary>Technical details</summary><p className="w-technical-id">{r.id}</p>{r.order&&<p className="w-technical-id">{r.order}</p>}</details></details>
        </article>)}
        {!(snapshot?.ownerRequests??[]).some(r=>r.status!=='Pending')&&<p>No recorded decisions.</p>}
        {(snapshot?.ownerRequests??[]).filter(r=>r.status!=='Pending').length>historyShown&&<button onClick={()=>setHistoryShown(historyShown+8)}>Show More Approval History</button>}
        <p className="w-caption">Recent decisions are retained across business cycles.</p></section>
        <section className="w-panel"><details open={(snapshot?.reviews??[]).some(r=>r.id===target)&&!(snapshot?.ownerRequests??[]).some(r=>r.id===target)}><summary>Workflow Review History</summary>
        {(snapshot?.reviews??[]).filter(r=>!(snapshot?.ownerRequests??[]).some(request=>request.id===r.id)).slice().reverse().slice(0,Math.max(workflowShown,(snapshot?.reviews??[]).filter(r=>!(snapshot?.ownerRequests??[]).some(request=>request.id===r.id)).slice().reverse().findIndex(r=>r.id===target)+1)).map(r=><article className="w-owner-request" id={r.id} key={r.id}>
            <h3>{shortApprovalReference(r.task)}</h3><p>{r.status} · {snapshot&&approvalCycle(snapshot.run,[snapshot.run])}</p>
            <p>{['Approved','Rejected'].includes(r.status)?'Workflow decision':'Workflow review in progress'}</p>
            <details><summary>Technical details</summary><p className="w-technical-id">{r.id}</p></details>
        </article>)}{(snapshot?.reviews??[]).filter(r=>!(snapshot?.ownerRequests??[]).some(request=>request.id===r.id)).length>workflowShown&&<button onClick={()=>setWorkflowShown(workflowShown+8)}>Show More Workflow History</button>}</details></section>
    </div>;
}
function BusinessApproval({s,request:r,wall,children}:{s:Snapshot;request:OwnerRequest;wall:number;children:React.ReactNode}) {
    const c=approvalCard(s,r,wall);
    const runs=[s.run,...(s.ownerRequests??[]).map(x=>x.run)];
    return <article className="w-panel w-business-approval" id={r.id}>
        <header><div><p className="w-eyebrow">{shortApprovalReference(r.order??r.task)} · {approvalCycle(r.run,runs)}</p><h3>{c.title}</h3><p>Requested by {c.employee} · {recordedTime(r.created)}</p></div><span className="w-approval-pending">Pending</span></header>
        <h4>Reason for Approval</h4><p>{c.reason}</p>
        <h4>Business Details</h4><dl className="w-evidence">{c.details.map((d,i)=><div key={i}><dt>{d.label}</dt><dd>{d.value}</dd></div>)}</dl>
        {c.products.length>0&&<div><h4>{r.step==='returnReview'?'Order products':'Products'}</h4><ul>{c.products.map((p,i)=><li key={i}>{p.name} × {p.quantity} · {p.unitPrice} each</li>)}</ul></div>}
        <h4>AI Recommendation</h4><p><strong>{c.recommendation}</strong></p>
        <div className="w-decision-impact"><h4>Decision Impact</h4><p><strong>If approved:</strong> {c.approveImpact}</p><p><strong>If rejected:</strong> {c.rejectImpact}</p></div>
        {children}
        <details><summary>View Details</summary><p>{shortApprovalReference(r.task)}{r.order&&` · ${shortApprovalReference(r.order)}`}</p><p>Business details reflect the current saved records. The existing workflow checks the request again before saving a decision.</p><details><summary>Technical details</summary><p className="w-technical-id">{r.id}</p>{r.order&&<p className="w-technical-id">{r.order}</p>}<p>Bound order version: {r.version??'Not applicable'}</p></details></details>
    </article>;
}
