export type ReviewDecision = 'Approved'|'Rejected';
export type DecisionNotice = {kind:'success'|'info'|'error'; title:string; message:string};
export const noticeDuration = 5000;
export const decisionSuccess = (decision:ReviewDecision):DecisionNotice => decision==='Approved'
    ? {kind:'success',title:'Approval completed',message:'Your decision was saved successfully. The task can now continue through its existing workflow.'}
    : {kind:'success',title:'Rejection recorded',message:'Your rejection was saved successfully. The task will not continue through the rejected step.'};
export const alreadyRecorded = (decision:ReviewDecision):DecisionNotice => ({kind:'info',title:'Decision already recorded',
    message:`This request has already been ${decision==='Approved'?'approved':'rejected'}. No additional decision was saved.`});
const failed:DecisionNotice = {kind:'error',title:'Decision not saved',message:'Your decision could not be saved. Check the request is current and use the active operations tab, then try again.'};
/** UI submission feedback only. Persistence, permissions and all decisions remain in existing modules. */
export function createApprovalFeedback(notify:(notice:DecisionNotice)=>void) {
    let inFlight=false;
    const shown=new Set<string>();
    function once(key:string,notice:DecisionNotice){if(shown.has(key))return;shown.add(key);notify(notice);}
    return {async submit(key:string,decision:ReviewDecision,save:()=>Promise<void>,current:()=>string|undefined) {
        if(inFlight)return 'ignored' as const;
        const status=current();
        if(status==='Approved'||status==='Rejected'){once(key,alreadyRecorded(status));return 'recorded' as const;}
        if(shown.has(key))return 'ignored' as const;
        inFlight=true;
        try {
            await save(); // Existing runtime resolves only after the committed checkpoint is published.
            once(key,decisionSuccess(decision));return 'saved' as const;
        } catch {
            const latest=current();
            if(latest==='Approved'||latest==='Rejected'){once(key,alreadyRecorded(latest));return 'recorded' as const;}
            notify(failed);return 'failed' as const;
        } finally {inFlight=false;}
    }};
}
