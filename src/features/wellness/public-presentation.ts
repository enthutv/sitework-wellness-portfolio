import type {Snapshot} from './runtime.ts';
import type {Kind} from './scenarios.ts';

export function publicTeamStatus(snapshot: Snapshot | null, rolloverEnabled = true) {
    if (!snapshot) return 'Preparing';
    if (snapshot.pause) return 'Standby';
    switch(snapshot.cycle?.phase) {
        case 'closing': return rolloverEnabled ? 'Starting a New Business Cycle' : 'Cycle Settled — Fresh Start Paused';
        case 'finishing': return 'Finishing Current Business Cycle';
        case 'waiting_review': return 'Waiting for Required Review';
        case 'waiting_work': return 'Waiting for Unresolved Work';
    }
    if (snapshot.generationPause) {
        if (snapshot.tasks.some(task => ['Pending','InProgress','AwaitingReview'].includes(task.status))) return 'Finishing Existing Work';
        if (snapshot.counters.awaitingReview > 0) return 'Waiting for Review';
        return 'New Work on Hold';
    }
    return 'Active';
}

export function intakeExplanation(reason: string) {
    switch (reason) {
        case 'domain_receipts': return 'The saved record limit has been reached. Existing payment, stock and approval records are protected.';
        case 'order_history': case 'inquiry_history': return 'Saved orders or inquiries have reached their limit. The team can still finish eligible follow-up work.';
        case 'open_reviews': return 'Too many reviews are still open. New work can resume when space becomes available.';
        case 'open_tasks': case 'active_orders': return 'Too much work is still open. New work can resume when space becomes available.';
        default: return 'New work is on hold while the team protects saved records and pending work.';
    }
}

const taskNames: Record<Kind, string> = {
    order: 'Process a customer order',
    healthClaim: 'Review a product claim',
    monitor: 'Monitor customer inquiries',
    followup: 'Follow up on a customer inquiry',
    inventory: 'Check inventory and stock availability',
    supplier: 'Prepare a supplier appointment',
    report: 'Prepare an operations report',
    return: 'Review and receive a return',
    refund: 'Review and settle a refund',
    codReconcile: 'Reconcile cash on delivery',
};
export function taskDescription(kind: Kind) { return taskNames[kind]; }
