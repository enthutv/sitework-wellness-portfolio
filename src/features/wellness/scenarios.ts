import { cartForSequence } from './catalog.ts';
import type { Method } from './domain.ts';
import type { Capability, EmployeeId } from './employees.ts';
export type Kind = 'order' | 'healthClaim' | 'monitor' | 'followup' | 'inventory' | 'supplier' | 'report' | 'return' | 'refund' | 'codReconcile';
export interface Scenario {
    kind: Kind;
    method?: Method;
    walkIn?: boolean;
    failDelivery?: boolean;
    lines?: {sku:string;quantity:number}[];
}
export interface Stage {
    owner: EmployeeId;
    step: Capability;
}
const owner: Record<Capability, EmployeeId> = { priorities: 'wellness:ceo', report: 'wellness:ceo', escalation: 'wellness:ceo', reportReview: 'wellness:ceo', assign: 'wellness:secretary', supplier: 'wellness:secretary', supplierReview: 'wellness:secretary', inquiry: 'wellness:sales', monitor: 'wellness:sales', followup: 'wellness:sales', customerReview: 'wellness:sales', create: 'wellness:orders', confirm: 'wellness:orders', complete: 'wellness:orders', reserve: 'wellness:inventory', stockCheck: 'wellness:inventory', inspect: 'wellness:inventory', stockReview: 'wellness:inventory', handover: 'wellness:fulfillment', transit: 'wellness:fulfillment', outbound: 'wellness:fulfillment', deliver: 'wellness:fulfillment', returnTransit: 'wellness:fulfillment', receiveReturn: 'wellness:fulfillment', claim: 'wellness:finance', verify: 'wellness:finance', codEligibility: 'wellness:finance', collect: 'wellness:finance', remit: 'wellness:finance', reconcile: 'wellness:finance', proposeRefund: 'wellness:finance', settleRefund: 'wellness:finance', paymentReview: 'wellness:finance', orderReview: 'wellness:quality', returnReview: 'wellness:quality', refundReview: 'wellness:quality' };
export function stages(s: Scenario): Stage[] {
    let steps: Capability[];
    switch (s.kind) {
        case 'order':
            steps = ['assign', 'inquiry', 'create', 'reserve', ...(s.method === 'COD' ? ['codEligibility' as const] : ['claim' as const, 'verify' as const]), 'orderReview', 'confirm', 'handover', ...(s.walkIn ? [] : ['transit' as const, 'outbound' as const, 'deliver' as const]), ...(s.failDelivery ? [] : s.method === 'COD' ? [] : ['reconcile' as const, 'complete' as const])];
            break;
        case 'healthClaim':
            steps = ['assign', 'inquiry', 'create', 'orderReview'];
            break;
        case 'return':
            steps = ['assign', 'returnReview', 'returnTransit', 'receiveReturn', 'inspect'];
            break;
        case 'refund':
            steps = ['assign', 'proposeRefund', 'refundReview', 'settleRefund'];
            break;
        case 'codReconcile':
            steps = ['assign', 'collect', 'remit', 'paymentReview', 'reconcile', 'complete'];
            break;
        case 'monitor':
            steps = ['assign', 'inquiry', 'monitor', 'customerReview'];
            break;
        case 'followup':
            steps = ['assign', 'followup', 'customerReview'];
            break;
        case 'inventory':
            steps = ['assign', 'stockCheck', 'stockReview'];
            break;
        case 'supplier':
            steps = ['assign', 'supplier', 'supplierReview'];
            break;
        case 'report':
            steps = ['assign', 'priorities', 'report', 'reportReview'];
            break;
    }
    return steps.map(step => ({ owner: owner[step], step }));
}
/** Each twentieth slot is a definite, justified claim rejection. No random outcomes. */
export function scenarioAt(sequence: number, focus: string, normalSequence = sequence): Scenario {
    if (sequence % 20 === 0)
        return { kind: 'healthClaim', method: 'GCash', lines: cartForSequence(sequence) };
    const deck: Scenario[] = [{ kind: 'order', method: 'GCash' }, { kind: 'order', method: 'COD' }, { kind: 'order', method: 'Cash', walkIn: true }, { kind: 'monitor' }, { kind: 'inventory' }, { kind: 'supplier' }, { kind: 'inventory' }, { kind: 'report' }, { kind: 'order', method: 'Maya' }, { kind: 'order', method: 'BankTransfer', failDelivery: true }];
    // Focus changes specialist routine preference, never invents past daily activity.
    const offset = focus === 'reconciliation' ? 1 : focus === 'handover' ? 2 : focus === 'reporting' ? 7 : 0;
    const scenario = deck[(normalSequence - 1 + offset) % deck.length];
    return scenario.kind === 'order' ? {...scenario,lines:cartForSequence(sequence)} : {...scenario};
}
