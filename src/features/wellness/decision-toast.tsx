'use client';
import type {DecisionNotice} from './approval-feedback';
export function DecisionToast({notice,onClose}:{notice:DecisionNotice|null;onClose:()=>void}) {
    return <div className="w-decision-toast-region" role="status" aria-live="polite" aria-atomic="true">
        {notice&&<div className={`w-decision-toast w-decision-toast-${notice.kind}`}>
            <div><strong>{notice.title}</strong><p>{notice.message}</p></div>
            <button type="button" aria-label="Close notification" onClick={onClose}>×</button>
        </div>}
    </div>;
}
