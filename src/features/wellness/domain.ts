/** Fictional, memory-only rules. No clock, storage, model or external integrations. */
export const scope = 'wellness_fictional' as const;
export type Method = 'GCash' | 'Maya' | 'BankTransfer' | 'Cash' | 'COD';
export type Shipment = 'NotRequired' | 'AwaitingHandover' | 'HandedOver' | 'InTransit' | 'OutForDelivery' | 'Delivered' | 'DeliveryFailed' | 'ReturnInTransit' | 'Returned';
export interface Product {
    sku: string;
    name: string;
    price: number;
}
export interface Lot {
    id: string;
    sku: string;
    expiresOn: string;
    onHand: number;
    reserved: number;
    quarantined: number;
}
export interface Address {
    street: string;
    barangay: string;
    city: string;
    province: string;
    postalCode: string;
}
export interface Inquiry {
    id: string;
    channel: 'Website' | 'Messenger' | 'WalkIn';
    customer: string;
    intent: string;
    healthClaim: boolean;
}
export interface Order {
    scope: typeof scope;
    id: string;
    version: number;
    inquiry: string;
    customer: string;
    intent: string;
    channel: Inquiry['channel'];
    lines: {
        sku: string;
        quantity: number;
        price: number;
    }[];
    total: number;
    method: Method;
    address?: Address;
    holds: string[];
    allocations: {
        lot: string;
        quantity: number;
    }[];
    status: 'Draft' | 'Confirmed' | 'Fulfilling' | 'Fulfilled' | 'Completed' | 'Cancelled' | 'ReviewRejected';
    review?: 'Approved' | 'Rejected';
    reviews: {
        version: number;
        decision: 'Approved' | 'Rejected';
        origin: 'generated_fixture';
    }[];
    codEligible: boolean;
    payment: 'Unpaid' | 'AwaitingVerification' | 'Validated' | 'CODPending' | 'Collected' | 'AwaitingRemittance' | 'Reconciled' | 'PaymentException';
    captured: number;
    collected: number;
    refunded: number;
    shipment: Shipment;
    path?: 'StorePickup' | 'BranchDropOff';
    refund?: {
        amount: number;
        status: 'Proposed' | 'Approved' | 'Rejected' | 'Settled';
    };
    returnReviewed: boolean;
    returnReceived: boolean;
    refundHistory: NonNullable<Order['refund']>[];
}
export interface State {
    scope: typeof scope;
    run: string;
    sequence: number;
    catalog: Product[];
    lots: Lot[];
    inquiries: Inquiry[];
    orders: Order[];
    receipts: Record<string, {
        fingerprint: string;
        order?: string;
    }>;
    references: string[];
    compactedReceipts?: number;
    cycleCommands?: true;
}
export type Action = {
    type: 'inquire';
    inquiry: Inquiry;
} | {
    type: 'create';
    inquiry: string;
    method: Method;
    lines: {
        sku: string;
        quantity: number;
    }[];
    address?: Address;
} | {
    type: 'address';
    address: Address;
} | {
    type: 'reserve';
} | {
    type: 'paymentClaim';
} | {
    type: 'verifyPayment';
    amount: number;
    reference: string;
} | {
    type: 'codEligibility';
    eligible: boolean;
} | {
    type: 'review';
    decision: 'Approved' | 'Rejected';
    origin: 'generated_fixture';
} | {
    type: 'confirm';
} | {
    type: 'handover';
    path?: 'StorePickup' | 'BranchDropOff';
    reference?: string;
} | {
    type: 'shipment';
    next: Shipment;
} | {
    type: 'reviewReturn';
    origin: 'generated_fixture';
} | {
    type: 'receiveStoreReturn';
} | {
    type: 'redeliver';
    origin: 'generated_fixture';
} | {
    type: 'collectCOD';
    amount: number;
    reference: string;
} | {
    type: 'remitCOD';
    amount: number;
    reference: string;
} | {
    type: 'reconcile';
} | {
    type: 'complete';
} | {
    type: 'cancel';
} | {
    type: 'proposeRefund';
    amount: number;
} | {
    type: 'reviewRefund';
    decision: 'Approved' | 'Rejected';
    origin: 'generated_fixture';
} | {
    type: 'settleRefund';
    reference: string;
};
export interface Command {
    key: string;
    sequence: number;
    order?: string;
    version?: number;
    today: string;
    action: Action;
}
export class WellnessError extends Error {
    readonly code: string;
    constructor(code: string) { super(code); this.code = code; }
}
function requireRule(ok: unknown, code: string): asserts ok {
    if (!ok)
        throw new WellnessError(code);
}
function integer(n: number, positive = false) { requireRule(Number.isSafeInteger(n) && n >= (positive ? 1 : 0) && n <= 100000000, 'invalid_integer'); return n; }
function text(s: string) { requireRule(typeof s === 'string' && s.trim().length > 0 && s.length <= 120, 'invalid_text'); }
function date(s: string) { const parsed = new Date(s + 'T00:00:00Z'); requireRule(/^\d{4}-\d{2}-\d{2}$/.test(s) && Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === s, 'invalid_date'); }
function addressComplete(a?: Address) { return !!a && [a.street, a.barangay, a.city, a.province, a.postalCode].every(v => typeof v === 'string' && v.trim().length > 0); }
function reference(s: State, ref: string) { requireRule(/^FIC-SWS-[A-Z0-9-]{1,80}$/.test(ref), 'fictional_reference_required'); requireRule(!s.references.includes(ref), 'duplicate_reference'); s.references.push(ref); }
export function initialState(run: string, catalog: Product[], lots: Lot[]): State {
    requireRule(/^FIC-SWS-[A-Z0-9-]+$/.test(run), 'fictional_run_required');
    requireRule(new Set(catalog.map(p => p.sku)).size === catalog.length, 'duplicate_sku');
    catalog.forEach(p => { text(p.sku); text(p.name); integer(p.price, true); });
    requireRule(new Set(lots.map(l => l.id)).size === lots.length, 'duplicate_lot');
    lots.forEach(l => { text(l.id); date(l.expiresOn); integer(l.onHand); integer(l.reserved); integer(l.quarantined); requireRule(catalog.some(p => p.sku === l.sku) && l.reserved + l.quarantined <= l.onHand, 'invalid_lot'); });
    return structuredClone({ scope, run, sequence: 0, catalog, lots, inquiries: [], orders: [], receipts: {}, references: [] });
}
/**
 * Retire only coordinator receipts whose evidence remains in the aggregate.
 * The canonical key binds to its sequence, so a retired key can never execute again.
 */
export function compactRoutineReceipts(state: State): State {
    const inquiries = new Set(state.inquiries.map(item => item.id));
    const orders = new Set(state.orders.map(item => item.id));
    const retained = {...state.receipts};
    let removed = 0;
    const prefix = `${state.run}-CMD-`;
    for (const [key, receipt] of Object.entries(state.receipts)) {
        if (!key.startsWith(prefix)) continue;
        let command: Command;
        try { command = JSON.parse(receipt.fingerprint); }
        catch { continue; }
        if (command?.key !== key || !Number.isSafeInteger(command.sequence) ||
            command.sequence < 1 || command.sequence > state.sequence || key !== prefix + command.sequence) continue;
        const action = command.action;
        const represented = action?.type === 'inquire' && inquiries.has(action.inquiry?.id) ||
            action?.type === 'create' && receipt.order === `${state.run}-ORDER-${command.sequence}` && orders.has(receipt.order);
        if (!represented) continue;
        delete retained[key];
        removed++;
    }
    return removed ? {...state, receipts:retained, compactedReceipts:(state.compactedReceipts ?? 0)+removed} : state;
}

/** Atomic immutable transition. Retry the identical command only; no external side effects. */
export function execute(input: State, command: Command): {
    state: State;
    order?: Order;
    replayed: boolean;
} {
    const fingerprint = JSON.stringify(command);
    const prior = Object.hasOwn(input.receipts, command.key) ? input.receipts[command.key] : undefined;
    if (prior) {
        requireRule(prior.fingerprint === fingerprint, 'idempotency_conflict');
        return { state: input, order: input.orders.find(o => o.id === prior.order), replayed: true };
    }
    text(command.key);
    integer(command.sequence, true);
    const coordinatorPrefix = `${input.run}-CMD-`;
    requireRule(!input.cycleCommands || command.key === coordinatorPrefix + command.sequence, 'wrong_cycle_command');
    requireRule(!command.key.startsWith(coordinatorPrefix) || command.key === coordinatorPrefix + command.sequence, 'command_key_sequence_mismatch');
    requireRule(command.sequence > input.sequence, 'stale_command');
    date(command.today);
    requireRule(Object.keys(input.receipts).length < 2000, 'capacity');
    const s = structuredClone(input);
    const a = structuredClone(command.action);
    let o = s.orders.find(v => v.id === command.order);
    if (a.type === 'inquire') {
        requireRule(s.inquiries.length < 300, 'capacity');
        const q = a.inquiry;
        [q.id, q.customer, q.intent].forEach(text);
        requireRule(['Website', 'Messenger', 'WalkIn'].includes(q.channel) && typeof q.healthClaim === 'boolean', 'invalid_inquiry');
        requireRule(!s.inquiries.some(v => v.id === q.id), 'duplicate_inquiry');
        s.inquiries.push(q);
    }
    else if (a.type === 'create') {
        const q = s.inquiries.find(v => v.id === a.inquiry);
        requireRule(q, 'unknown_inquiry');
        requireRule(!s.orders.some(v => v.intent === q.intent && v.customer === q.customer), 'duplicate_order');
        requireRule(s.orders.length < 300, 'capacity');
        requireRule(['GCash', 'Maya', 'BankTransfer', 'Cash', 'COD'].includes(a.method), 'invalid_method');
        requireRule(q.channel === 'WalkIn' || a.method !== 'Cash', 'cash_walkin_only');
        requireRule(q.channel !== 'WalkIn' || a.method !== 'COD', 'cod_delivery_only');
        requireRule(a.lines.length > 0 && a.lines.length <= 30 && new Set(a.lines.map(l => l.sku)).size === a.lines.length, 'invalid_lines');
        const lines = a.lines.map(l => { integer(l.quantity, true); const p = s.catalog.find(v => v.sku === l.sku); requireRule(p, 'unknown_sku'); integer(p.price * l.quantity, true); return { ...l, price: p.price }; });
        const total = integer(lines.reduce((n, l) => n + l.price * l.quantity, 0), true);
        o = { scope, id: `${s.run}-ORDER-${command.sequence}`, version: 1, inquiry: q.id, customer: q.customer, intent: q.intent, channel: q.channel, lines, total, method: a.method, address: a.address, holds: q.healthClaim ? ['unsupported_health_claim'] : [], allocations: [], status: 'Draft', codEligible: false, reviews: [], payment: a.method === 'COD' ? 'CODPending' : 'Unpaid', captured: 0, collected: 0, refunded: 0, shipment: q.channel === 'WalkIn' ? 'NotRequired' : 'AwaitingHandover', returnReviewed: false, returnReceived: false, refundHistory: [] };
        if (s.orders.some(v => v.customer === q.customer && JSON.stringify(v.lines) === JSON.stringify(lines) && v.status !== 'Cancelled'))
            o.holds.push('possible_duplicate');
        s.orders.push(o);
    }
    else {
        requireRule(o, 'unknown_order');
        requireRule(command.version === o.version, 'stale_version');
        const draft = () => requireRule(o!.status === 'Draft', 'invalid_order_state');
        const reserved = () => requireRule(o!.allocations.length > 0 && o!.allocations.every(x => s.lots.find(l => l.id === x.lot)!.expiresOn > command.today), 'stock_missing_or_expired');
        const ready = () => { requireRule(o!.holds.length === 0, 'blocking_hold'); requireRule(o!.channel === 'WalkIn' || addressComplete(o!.address), 'incomplete_address'); reserved(); requireRule(o!.method === 'COD' ? o!.codEligible : o!.payment === 'Validated', 'payment_not_ready'); };
        switch (a.type) {
            case 'address':
                draft();
                requireRule(addressComplete(a.address), 'incomplete_address');
                o.address = a.address;
                o.review = undefined;
                break;
            case 'reserve': {
                draft();
                requireRule(!o.allocations.length, 'already_reserved');
                for (const line of o.lines) {
                    let remaining = line.quantity;
                    for (const lot of s.lots.filter(l => l.sku === line.sku && l.expiresOn > command.today).sort((x, y) => x.expiresOn.localeCompare(y.expiresOn) || x.id.localeCompare(y.id))) {
                        const n = Math.min(remaining, lot.onHand - lot.reserved - lot.quarantined);
                        if (n) {
                            lot.reserved += n;
                            o.allocations.push({ lot: lot.id, quantity: n });
                            remaining -= n;
                        }
                    }
                    requireRule(!remaining, 'insufficient_unexpired_stock');
                }
                o.review = undefined;
                break;
            }
            case 'paymentClaim':
                draft();
                requireRule(o.method !== 'COD' && o.payment === 'Unpaid', 'invalid_payment_state');
                o.payment = 'AwaitingVerification';
                break;
            case 'verifyPayment':
                draft();
                requireRule(o.method !== 'COD' && o.payment === 'AwaitingVerification', 'invalid_payment_state');
                integer(a.amount, true);
                reference(s, a.reference);
                if (a.amount !== o.total) {
                    o.payment = 'PaymentException';
                    o.holds.push('payment_discrepancy');
                }
                else {
                    o.payment = 'Validated';
                    o.captured = a.amount;
                }
                break;
            case 'codEligibility':
                draft();
                requireRule(o.method === 'COD', 'invalid_payment_state');
                o.codEligible = a.eligible;
                o.review = undefined;
                break;
            case 'review':
                draft();
                requireRule(!o.review, 'decision_already_recorded');
                requireRule(a.origin === 'generated_fixture', 'fictional_decision_required');
                if (a.decision === 'Approved')
                    ready();
                requireRule(['Approved', 'Rejected'].includes(a.decision), 'invalid_decision');
                o.reviews.push({ version: o.version, decision: a.decision, origin: a.origin });
                o.review = a.decision;
                if (a.decision === 'Rejected') {
                    o.status = 'ReviewRejected';
                    release(s, o);
                }
                break;
            case 'confirm':
                draft();
                requireRule(o.review === 'Approved', 'review_required');
                ready();
                o.status = 'Confirmed';
                break;
            case 'handover':
                requireRule(o.status === 'Confirmed', 'invalid_order_state');
                reserved();
                if (o.channel !== 'WalkIn') {
                    requireRule(a.path === 'StorePickup' || a.path === 'BranchDropOff', 'handover_path_required');
                    reference(s, a.reference ?? '');
                    o.path = a.path;
                    o.shipment = 'HandedOver';
                }
                else
                    requireRule(!a.path && !a.reference, 'walkin_no_courier');
                for (const x of o.allocations) {
                    const l = s.lots.find(l => l.id === x.lot)!;
                    l.reserved -= x.quantity;
                    l.onHand -= x.quantity;
                }
                o.status = o.channel === 'WalkIn' ? 'Fulfilled' : 'Fulfilling';
                break;
            case 'shipment': {
                requireRule(o.status === 'Fulfilling', 'invalid_order_state');
                const edges: Partial<Record<Shipment, Shipment[]>> = { HandedOver: ['InTransit'], InTransit: ['OutForDelivery'], OutForDelivery: ['Delivered', 'DeliveryFailed'], DeliveryFailed: ['ReturnInTransit'], Delivered: ['ReturnInTransit'], ReturnInTransit: ['Returned'] };
                requireRule(edges[o.shipment]?.includes(a.next), 'invalid_shipment_transition');
                if (a.next === 'ReturnInTransit')
                    requireRule(o.returnReviewed, 'return_review_required');
                o.shipment = a.next;
                if (a.next === 'Delivered')
                    o.status = 'Fulfilled';
                if (a.next === 'Returned') {
                    o.returnReceived = true;
                    for (const x of o.allocations) {
                        const l = s.lots.find(l => l.id === x.lot)!;
                        l.onHand += x.quantity;
                        l.quarantined += x.quantity;
                    }
                    o.status = 'Fulfilled';
                }
                break;
            }
            case 'reviewReturn':
                requireRule(a.origin === 'generated_fixture' && !o.returnReviewed && (['Delivered', 'DeliveryFailed'].includes(o.shipment) || (o.channel === 'WalkIn' && ['Fulfilled', 'Completed'].includes(o.status))), 'return_not_eligible');
                o.returnReviewed = true;
                if (o.status === 'Fulfilled' || o.status === 'Completed')
                    o.status = 'Fulfilling';
                break;
            case 'receiveStoreReturn':
                requireRule(o.channel === 'WalkIn' && o.status === 'Fulfilling' && o.returnReviewed && !o.returnReceived, 'return_not_eligible');
                for (const x of o.allocations) {
                    const l = s.lots.find(l => l.id === x.lot)!;
                    l.onHand += x.quantity;
                    l.quarantined += x.quantity;
                }
                o.returnReceived = true;
                o.status = 'Fulfilled';
                break;
            case 'redeliver':
                requireRule(a.origin === 'generated_fixture' && o.shipment === 'DeliveryFailed' && !o.returnReviewed, 'redelivery_not_eligible');
                o.shipment = 'OutForDelivery';
                break;
            case 'collectCOD':
                requireRule(o.method === 'COD' && o.shipment === 'Delivered' && o.payment === 'CODPending', 'invalid_payment_state');
                integer(a.amount);
                reference(s, a.reference);
                o.collected = a.amount;
                o.payment = a.amount === o.total ? 'Collected' : 'PaymentException';
                if (a.amount !== o.total)
                    o.holds.push('cod_collection_discrepancy');
                break;
            case 'remitCOD':
                requireRule(o.method === 'COD' && o.payment === 'Collected', 'invalid_payment_state');
                integer(a.amount);
                reference(s, a.reference);
                o.payment = a.amount === o.collected ? 'AwaitingRemittance' : 'PaymentException';
                if (a.amount === o.collected)
                    o.captured = a.amount;
                else
                    o.holds.push('cod_remittance_discrepancy');
                break;
            case 'reconcile':
                requireRule(o.status === 'Fulfilled' && o.shipment !== 'Returned', 'invalid_order_state');
                requireRule(o.method === 'COD' ? o.payment === 'AwaitingRemittance' : o.payment === 'Validated', 'invalid_payment_state');
                o.payment = 'Reconciled';
                break;
            case 'complete':
                requireRule(o.status === 'Fulfilled' && o.payment === 'Reconciled' && o.holds.length === 0 && !o.refund && !o.returnReviewed, 'completion_blocked');
                o.status = 'Completed';
                break;
            case 'cancel':
                requireRule(['Draft', 'Confirmed'].includes(o.status), 'return_required');
                release(s, o);
                o.status = 'Cancelled';
                break;
            case 'proposeRefund':
                requireRule(o.status === 'Cancelled' || o.status === 'ReviewRejected' || o.returnReceived, 'refund_not_eligible');
                integer(a.amount, true);
                requireRule(!o.refund || ['Settled', 'Rejected'].includes(o.refund.status), 'refund_pending');
                requireRule(a.amount <= o.captured - o.refunded, 'refund_limit');
                if (o.refund)
                    o.refundHistory.push({ ...o.refund });
                o.refund = { amount: a.amount, status: 'Proposed' };
                break;
            case 'reviewRefund':
                requireRule(a.origin === 'generated_fixture' && o.refund?.status === 'Proposed', 'refund_review_required');
                requireRule(['Approved', 'Rejected'].includes(a.decision), 'invalid_decision');
                o.refund.status = a.decision;
                break;
            case 'settleRefund':
                requireRule(o.refund?.status === 'Approved', 'refund_approval_required');
                requireRule(o.refund.amount <= o.captured - o.refunded, 'refund_limit');
                reference(s, a.reference);
                o.refunded += o.refund.amount;
                o.refund.status = 'Settled';
                break;
            default: throw new WellnessError('unknown_action');
        }
        o.version++;
    }
    s.sequence = command.sequence;
    s.receipts[command.key] = { fingerprint, order: o?.id };
    return { state: s, order: o, replayed: false };
}
function release(s: State, o: Order) {
    for (const x of o.allocations)
        s.lots.find(l => l.id === x.lot)!.reserved -= x.quantity;
    o.allocations = [];
}
/** Read-only waiting-state projection; no scheduler or automatic decision. */
export function orderReadiness(state: State, id: string, today: string) {
    date(today);
    const order = state.orders.find(o => o.id === id);
    requireRule(order, 'unknown_order');
    const blockers = [...order.holds];
    if (order.channel !== 'WalkIn' && !addressComplete(order.address))
        blockers.push('incomplete_address');
    if (!order.allocations.length || order.allocations.some(a => state.lots.find(l => l.id === a.lot)!.expiresOn <= today))
        blockers.push('stock_missing_or_expired');
    if (order.method === 'COD' ? !order.codEligible : !['Validated', 'Reconciled'].includes(order.payment))
        blockers.push('payment_not_ready');
    const status = order.status !== 'Draft' ? order.status : blockers.includes('incomplete_address') ? 'AwaitingAddress' : blockers.includes('stock_missing_or_expired') ? 'AwaitingStock' : blockers.includes('payment_not_ready') ? 'AwaitingPayment' : blockers.length ? 'Blocked' : 'AwaitingReview';
    return { scope, status, blockers, version: order.version };
}
