import { addCatalogProducts, legacyProduct, legacyLot } from './catalog.ts';
import { WellnessKnowledge, type KnowledgeCheckpoint, type KnowledgeCommand } from './knowledge.ts';
import { compactRoutineReceipts, execute, initialState, orderReadiness, WellnessError, scope, type State, type Action } from './domain.ts';
import { ActiveClock, manila, type Clock } from './clock.ts';
import { employees, capable, onBreak, type EmployeeId, type Capability } from './employees.ts';
import { scenarioAt, stages, type Scenario, type Stage } from './scenarios.ts';
export const limits = { openTasks: 100, openReviews: 100, due: 100, orders: 300, activeOrders: 100, terminalTasks: 200, terminalReviews: 200, events: 1000 } as const;
type TaskStatus = 'Pending' | 'InProgress' | 'AwaitingReview' | 'Waiting' | 'Escalated' | 'Completed' | 'Rejected';
type ReviewStatus = 'AwaitingPreparation' | 'AwaitingReview' | 'Approved' | 'Rejected';
export interface Task {
    scope: typeof scope;
    id: string;
    sequence: number;
    scenario: Scenario;
    stages: Stage[];
    stage: number;
    status: TaskStatus;
    review: string;
    order?: string;
    inquiry?: string;
    notBefore?: number;
    root?: string;
    started?: number;
    work?: number;
    reason?: string;
    summary?: string;
}
export interface Review {
    scope: typeof scope;
    id: string;
    task: string;
    status: ReviewStatus;
    origin: 'generated_fixture';
    version?: number;
    reason?: string;
}
export interface OwnerRequest {
    id: string;
    run: string;
    task: string;
    order?: string;
    employee: EmployeeId;
    kind: Scenario['kind'];
    step: Capability;
    version?: number;
    created: number;
    status: 'Pending' | 'Approved' | 'Rejected';
    rejectionReason?: string;
    source?: 'Owner' | 'Workflow';
    reviewer?: string;
    decided?: number;
}
export interface OwnerDecision { id: string; run: string; version?: number; decision: 'Approved' | 'Rejected'; reviewer: string; rejectionReason?: string }
const ownerAutoSteps: Capability[] = ['supplierReview', 'reportReview', 'customerReview'];
export interface Event {
    scope: typeof scope;
    sequence: number;
    task?: string;
    actor?: EmployeeId;
    receiver?: EmployeeId;
    step?: Capability;
    type: string;
    reason?: string;
    wall: number;
    manilaDate: string;
    active: number;
}
interface Due {
    scenario: Scenario;
    order?: string;
    inquiry?: string;
    notBefore?: number;
    root: string;
}
const terminal = (t: Task) => t.status === 'Completed' || t.status === 'Rejected';
const resolved = (r: Review) => r.status === 'Approved' || r.status === 'Rejected';
const isReview = (s: Capability) => s.endsWith('Review');
const address = { street: 'Fictional Wellness Lane', barangay: 'Fictional Barangay', city: 'Fictional City', province: 'Fictional Province', postalCode: '0000' };
export function openingState(run: string) { return addCatalogProducts(initialState(run,[legacyProduct],[legacyLot])); }
export const cycleTarget = 300;
export interface BusinessCycle {
    number: number;
    phase: 'active' | 'finishing' | 'waiting_review' | 'waiting_work' | 'closing';
    reason?: 'completed_target' | 'capacity';
}
export interface WellnessCheckpoint {
    businessResetAt?: number;
    ownerRequests?: OwnerRequest[];
    nextOwnerRequest?: number;
    domain: State;
    cycle?: BusinessCycle;
    knowledge: KnowledgeCheckpoint;
    tasks: Task[];
    reviews: Review[];
    due: Due[];
    events: Event[];
    sequence: number;
    scenarioSequence: number;
    eventSequence: number;
    active: number;
    nextSlot: number;
    generation: boolean;
    capacity?: string;
    totals: {tasks:number; requests:number; approved:number; rejected:number; completed:number; skippedSlots:number};
}
/** Explicit tick() only. No timer, network, persistence, real employee or approval API. */
export class WellnessCoordinator {
    private businessResetAt?: number;
    private ownerRequests?: OwnerRequest[];
    private nextOwnerRequest = 60000;
    private clock: ActiveClock;
    private cycle?: BusinessCycle;
    private knowledge: WellnessKnowledge;
    private domain: State;
    private tasks: Task[] = [];
    private reviews: Review[] = [];
    private due: Due[] = [];
    private events: Event[] = [];
    private sequence = 0;
    private scenarioSequence = 0;
    private eventSequence = 0;
    private nextSlot = 6000;
    private generation = true;
    private totals = { tasks: 0, requests: 0, approved: 0, rejected: 0, completed: 0, skippedSlots: 0 };
    private capacity?: string;
    private scenario: (sequence: number, focus: string) => Scenario;
    constructor(clock: Clock, state: State, scenario: (sequence: number, focus: string) => Scenario = scenarioAt) { this.scenario = scenario; this.clock = new ActiveClock(clock); this.domain = structuredClone(state); this.knowledge = new WellnessKnowledge(state.run); }
    checkpoint(): WellnessCheckpoint {
        return structuredClone({
            businessResetAt:this.businessResetAt, ownerRequests:this.ownerRequests, nextOwnerRequest:this.nextOwnerRequest,
            domain: this.domain, cycle:this.cycle, knowledge: this.knowledge.checkpoint(), tasks: this.tasks,
            reviews: this.reviews, due: this.due, events: this.events, sequence: this.sequence,
            scenarioSequence: this.scenarioSequence, eventSequence: this.eventSequence,
            active: this.clock.active, nextSlot: this.nextSlot, generation: this.generation,
            capacity: this.capacity, totals: this.totals,
        });
    }
    static restore(clock: Clock, checkpoint: WellnessCheckpoint) {
        const { domain, knowledge, active, ...state } = structuredClone(checkpoint);
        const engine = new WellnessCoordinator(clock, addCatalogProducts(domain));
        Object.assign(engine, state);
        engine.knowledge.restore(knowledge);
        engine.clock.active = active;
        return engine;
    }
    /** Legacy records establish their first interval without guessing their age. */
    initializeBusinessReset(wall: number) {
        if (this.businessResetAt !== undefined) return false;
        if (!Number.isSafeInteger(wall) || wall < 0) throw new Error('invalid_reset_time');
        this.businessResetAt = wall;
        return true;
    }
    /** Disposable operations only; caller commits atomically before publishing. */
    resetDailyBusiness(wall: number, newRun: () => string) {
        this.initializeBusinessReset(wall);
        if (wall - this.businessResetAt! < 24 * 60 * 60 * 1000) return false;
        // Pending decisions need their original order, version and workflow context.
        if (this.ownerRequests?.some(request => request.status === 'Pending')) return false;
        const run = newRun();
        if (run === this.domain.run || !/^FIC-SWS-[A-Z0-9]+$/.test(run)) throw new Error('invalid_reset_identity');
        const knowledge = this.knowledge.checkpoint();
        // Keep documents, evidence, approval bindings, usage and knowledge command receipts.
        knowledge.state.priorRuns = [...new Set(knowledge.state.proposals.flatMap(p => p.evidence.map(e => e.run)))];
        knowledge.state.run = run;
        knowledge.eventCursor = 0;
        const catalog = structuredClone(this.domain.catalog);
        this.domain = openingState(run);
        this.domain.catalog = catalog;
        this.domain.cycleCommands = true;
        this.knowledge.restore(knowledge);
        this.tasks = []; this.reviews = []; this.due = []; this.events = [];
        if (this.ownerRequests) this.ownerRequests = [];
        this.nextOwnerRequest = 60000;
        this.sequence = 0; this.scenarioSequence = 0; this.eventSequence = 0;
        this.nextSlot = 6000; this.capacity = undefined;
        this.totals = {tasks:0, requests:0, approved:0, rejected:0, completed:0, skippedSlots:0};
        this.clock.active = 0; this.clock.resume();
        this.cycle = {number:(this.cycle?.number ?? 1) + 1, phase:'active'};
        this.businessResetAt = wall;
        return true;
    }
    enableOwnerReviews() { this.ownerRequests ??= []; }
    ownerDecision(command: OwnerDecision) {
        const request = this.ownerRequests?.find(r => r.id === command.id && r.run === command.run);
        if (!request || request.status !== 'Pending' || command.run !== this.domain.run ||
            request.version !== command.version || !command.reviewer.trim() || command.reviewer.length > 80 ||
            !['Approved', 'Rejected'].includes(command.decision)) throw new WellnessError('owner_decision_not_current');
        if (command.rejectionReason !== undefined && (command.decision !== 'Rejected' || typeof command.rejectionReason !== 'string' || command.rejectionReason.length > 500)) throw new WellnessError('invalid_rejection_reason');
        this.decideOwner(request, command.decision, 'Owner', command.reviewer);
        if (command.rejectionReason?.trim()) request.rejectionReason = command.rejectionReason.trim();
    }
    private decideOwner(request: OwnerRequest, decision: 'Approved' | 'Rejected', source: 'Owner' | 'Workflow', reviewer?: string) {
        const task = this.tasks.find(t => t.id === request.task);
        const stage = task?.stages[task.stage];
        const wall = this.clock.read().wall;
        if (!task || !stage || stage.step !== request.step || request.status !== 'Pending' ||
            !this.eligible(task, wall) || this.order(task)?.version !== request.version)
            throw new WellnessError('review_not_current_or_eligible');
        if (decision === 'Approved') this.perform(task, stage.step, wall);
        else {
            if (stage.step === 'orderReview') this.command(task, {type:'review', decision:'Rejected', origin:'generated_fixture'}, wall);
            if (stage.step === 'refundReview') this.command(task, {type:'reviewRefund', decision:'Rejected', origin:'generated_fixture'}, wall);
            const review = this.review(task);
            review.status = 'Rejected'; review.reason = 'owner_rejected';
            this.totals.rejected++;
        }
        request.status = decision; request.source = source; request.reviewer = reviewer; request.decided = wall;
        this.emit('OwnerReviewDecided', wall, task, stage, source === 'Owner' ? 'human_decision' : 'workflow_decision');
        task.started = undefined;
        if (decision === 'Rejected') {
            task.status = 'Rejected'; task.reason = 'owner_rejected';
            this.emit('TaskRejected', wall, task, stage, 'owner_rejected');
            return;
        }
        this.knowledge.applied(task, stage.step, stage.owner, wall);
        this.emit('StageCompleted', wall, task, stage);
        task.stage++;
        if (task.stage === task.stages.length) this.finish(task, wall);
        else { task.status = 'Pending'; this.emit('HandoverRecorded', wall, task, stage, undefined, task.stages[task.stage].owner); }
    }
    knowledgeCommand(command: KnowledgeCommand) { this.knowledge.command(command, this.clock.read().wall); }
    pause() { this.clock.pause(); }
    resume() { this.clock.resume(); }
    dispose() { this.clock.dispose(); }
    setGeneration(enabled: boolean) { this.generation = enabled; }
    snapshot() { return structuredClone({ scope, run: this.domain.run, ownerRequests:this.ownerRequests, cycle:this.cycle, active: this.clock.active, pause: this.clock.reason, generationPause: this.capacity, focus: manila(this.clock.read().wall).focus, domain: this.domain, knowledge: this.knowledge.snapshot(), tasks: this.tasks, reviews: this.reviews, due: this.due, events: this.events, counters: { ...this.totals, awaitingPreparation: this.reviews.filter(r => r.status === 'AwaitingPreparation').length, awaitingReview: this.reviews.filter(r => r.status === 'AwaitingReview').length, waitingOrEscalated: this.tasks.filter(t => t.status === 'Waiting' || t.status === 'Escalated').length }, employees: employees.map(e => ({ id: e.id, onBreak: onBreak(e.id, this.clock.read().wall), task: this.tasks.find(t => !terminal(t) && t.started !== undefined && t.stages[t.stage]?.owner === e.id)?.id })) }); }
    private emit(type: string, wall: number, task?: Task, stage?: Stage, reason?: string, receiver?: EmployeeId) {
        this.events.push({ scope, sequence: ++this.eventSequence, task: task?.id, actor: stage?.owner, receiver, step: stage?.step, type, reason, wall, manilaDate: manila(wall).date, active: this.clock.active });
        if (this.events.length > limits.events)
            this.events.shift();
    }
    private review(t: Task) { return this.reviews.find(r => r.id === t.review)!; }
    private order(t: Task) { return this.domain.orders.find(o => o.id === t.order); }
    private command(t: Task, a: Action, wall: number) {
        const o = this.order(t), sequence = this.domain.sequence + 1;
        const result = execute(this.domain, { key: `${this.domain.run}-CMD-${sequence}`, sequence, order: o?.id, version: o?.version, today: manila(wall).date, action: a });
        this.domain = result.state;
        if (result.order)
            t.order = result.order.id;
    }
    private prune() {
        // Remove only terminal, dependency-free task/review pairs. Domain dependencies are retained.
        const old = this.tasks.filter(terminal);
        for (const t of old) {
            if (this.tasks.filter(terminal).length <= limits.terminalTasks && this.reviews.filter(resolved).length <= limits.terminalReviews)
                break;
            if (this.due.some(d => d.root === t.id) || this.tasks.some(x => !terminal(x) && x.root === t.id))
                continue;
            this.tasks = this.tasks.filter(x => x !== t);
            this.reviews = this.reviews.filter(r => r.task !== t.id);
        }
    }
    private capacityReason(followup: boolean) {
        if (this.tasks.filter(t => !terminal(t)).length >= limits.openTasks)
            return 'open_tasks';
        if (this.reviews.filter(r => !resolved(r)).length >= limits.openReviews)
            return 'open_reviews';
        if (this.tasks.filter(terminal).length >= limits.terminalTasks && !this.tasks.some(t => terminal(t) && !this.due.some(d => d.root === t.id) && !this.tasks.some(x => !terminal(x) && x.root === t.id)))
            return 'retained_dependencies';
        const pendingOrders = this.tasks.filter(t => !terminal(t) && !t.order && ['order', 'healthClaim'].includes(t.scenario.kind)).length;
        if (!followup && this.domain.orders.length + pendingOrders >= limits.orders)
            return 'order_history';
        const pendingInquiries = this.tasks.filter(t => !terminal(t) && t.stages.slice(t.stage).some(s => s.step === 'inquiry')).length;
        if (!followup && this.domain.inquiries.length + pendingInquiries >= 300)
            return 'inquiry_history';
        if (!followup && this.domain.orders.filter(o => !['Completed', 'Cancelled', 'ReviewRejected'].includes(o.status)).length + pendingOrders >= limits.activeOrders)
            return 'active_orders';
        const reservedCommands = this.tasks.filter(t => !terminal(t) && t.status !== 'Waiting' && t.status !== 'Escalated').reduce((n, t) => n + t.stages.length - t.stage, 0);
        const projected = reservedCommands + this.due.length * 10 + (followup ? 0 : 25);
        if (Object.keys(this.domain.receipts).length + projected >= 2000)
            this.domain = compactRoutineReceipts(this.domain);
        if (Object.keys(this.domain.receipts).length + projected >= 2000)
            return 'domain_receipts';
        if (this.due.length >= limits.due && !this.due.some(d => (d.notBefore ?? 0) <= this.clock.active))
            return 'due_intents';
    }
    private enqueue(d: Due, wall: number, t: Task) {
        if (this.due.some(x => x.root === d.root && x.scenario.kind === d.scenario.kind))
            return;
        if (this.due.length >= limits.due) {
            t.status = 'Escalated';
            t.reason = 'due_capacity';
            this.emit('Escalated', wall, t, undefined, t.reason);
            return;
        }
        this.due.push(d);
        this.emit('FollowupQueued', wall, t, undefined, d.scenario.kind);
    }
    private generate(wall: number, followupsOnly = false) {
        this.prune();
        const dueIndex = this.due.findIndex(d => (d.notBefore ?? 0) <= this.clock.active);
        // A rejection sample keeps its normal slot unless it would starve queued business work.
        if (followupsOnly && dueIndex < 0) return;
        const sampleSlot = (this.sequence + 1) % 20 === 0;
        const freshHold = this.capacityReason(false);
        const useFollowup = dueIndex >= 0 && (followupsOnly || !sampleSlot || Boolean(freshHold));
        const reason = useFollowup ? this.capacityReason(true) : freshHold;
        this.capacity = reason ?? (useFollowup ? freshHold : undefined);
        if (reason) {
            this.totals.skippedSlots++;
            this.emit('GenerationPaused', wall, undefined, undefined, reason);
            return;
        }
        const sequence = ++this.sequence;
        const follow = useFollowup ? this.due.splice(dueIndex, 1)[0] : undefined;
        const scenario = follow?.scenario ?? (this.scenario === scenarioAt ? scenarioAt(sequence, manila(wall).focus, sequence % 20 === 0 ? this.scenarioSequence : ++this.scenarioSequence) : this.scenario(sequence, manila(wall).focus));
        const id = `${this.domain.run}-TASK-${sequence}`, review = `${id}-REVIEW`;
        const task: Task = { scope, id, sequence, scenario: structuredClone(scenario), stages: stages(scenario), stage: 0, status: 'Pending', review, order: follow?.order, inquiry: follow?.inquiry, notBefore: follow?.notBefore, root: follow?.root };
        this.tasks.push(task);
        this.reviews.push({ scope, id: review, task: id, status: 'AwaitingPreparation', origin: 'generated_fixture' });
        this.totals.tasks++;
        this.totals.requests++;
        this.emit('TaskGenerated', wall, task);
        this.emit('ReviewRequested', wall, task);
    }
    private eligible(t: Task, wall: number) {
        const o = this.order(t), kind = t.scenario.kind;
        if (kind === 'healthClaim')
            return !!o && o.status === 'Draft' && o.holds.includes('unsupported_health_claim');
        if (kind === 'order')
            return !!o && orderReadiness(this.domain, o.id, manila(wall).date).blockers.length === 0;
        if (kind === 'return')
            return !!o && o.shipment === 'DeliveryFailed' && !o.returnReviewed;
        if (kind === 'refund')
            return !!o && o.refund?.status === 'Proposed' && o.refund.amount <= o.captured - o.refunded;
        if (kind === 'codReconcile')
            return !!o && o.payment === 'AwaitingRemittance' && o.captured === o.total;
        return !!t.summary;
    }
    private perform(t: Task, step: Capability, wall: number) {
        const o = this.order(t), ref = (kind: string) => `FIC-SWS-${t.sequence}-${kind}`;
        switch (step) {
            case 'assign': return;
            case 'inquiry':
                this.command(t, { type: 'inquire', inquiry: { id: `${t.id}-INQUIRY`, channel: t.scenario.walkIn ? 'WalkIn' : t.sequence % 2 ? 'Website' : 'Messenger', customer: `Fictional Customer ${t.sequence}`, intent: `FIC-CART-${t.sequence}`, healthClaim: t.scenario.kind === 'healthClaim' } }, wall);
                t.inquiry = `${t.id}-INQUIRY`;
                return;
            case 'create':
                this.command(t, { type: 'create', inquiry: `${t.id}-INQUIRY`, method: t.scenario.method ?? 'GCash', lines: t.scenario.lines ?? [{sku:legacyProduct.sku,quantity:2}], address: t.scenario.walkIn ? undefined : address }, wall);
                return;
            case 'reserve':
                this.command(t, { type: 'reserve' }, wall);
                return;
            case 'claim':
                this.command(t, { type: 'paymentClaim' }, wall);
                return;
            case 'verify':
                this.command(t, { type: 'verifyPayment', amount: o!.total, reference: ref('PAY') }, wall);
                return;
            case 'codEligibility':
                this.command(t, { type: 'codEligibility', eligible: true }, wall);
                return;
            case 'confirm':
                this.command(t, { type: 'confirm' }, wall);
                return;
            case 'handover':
                this.command(t, o!.channel === 'WalkIn' ? { type: 'handover' } : { type: 'handover', path: t.sequence % 2 ? 'StorePickup' : 'BranchDropOff', reference: ref('SHIP') }, wall);
                return;
            case 'transit':
                this.command(t, { type: 'shipment', next: 'InTransit' }, wall);
                return;
            case 'outbound':
                this.command(t, { type: 'shipment', next: 'OutForDelivery' }, wall);
                return;
            case 'deliver':
                this.command(t, { type: 'shipment', next: t.scenario.failDelivery ? 'DeliveryFailed' : 'Delivered' }, wall);
                return;
            case 'collect':
                this.command(t, { type: 'collectCOD', amount: o!.total, reference: ref('COLLECT') }, wall);
                return;
            case 'remit':
                this.command(t, { type: 'remitCOD', amount: o!.collected, reference: ref('REMIT') }, wall);
                return;
            case 'reconcile':
                this.command(t, { type: 'reconcile' }, wall);
                return;
            case 'complete':
                this.command(t, { type: 'complete' }, wall);
                return;
            case 'returnTransit':
                this.command(t, { type: 'shipment', next: 'ReturnInTransit' }, wall);
                return;
            case 'receiveReturn':
                this.command(t, { type: 'shipment', next: 'Returned' }, wall);
                return;
            case 'proposeRefund':
                this.command(t, { type: 'proposeRefund', amount: o!.captured - o!.refunded }, wall);
                return;
            case 'settleRefund':
                this.command(t, { type: 'settleRefund', reference: ref('REFUND') }, wall);
                return;
            case 'orderReview':
            case 'returnReview':
            case 'refundReview':
            case 'paymentReview':
            case 'customerReview':
            case 'stockReview':
            case 'supplierReview':
            case 'reportReview': {
                const r = this.review(t);
                if (!this.eligible(t, wall) || r.version !== o?.version)
                    throw new WellnessError('review_not_current_or_eligible');
                const rejection = t.scenario.kind === 'healthClaim';
                if (step === 'orderReview')
                    this.command(t, { type: 'review', decision: rejection ? 'Rejected' : 'Approved', origin: 'generated_fixture' }, wall);
                if (step === 'returnReview')
                    this.command(t, { type: 'reviewReturn', origin: 'generated_fixture' }, wall);
                if (step === 'refundReview')
                    this.command(t, { type: 'reviewRefund', decision: 'Approved', origin: 'generated_fixture' }, wall);
                r.status = rejection ? 'Rejected' : 'Approved';
                r.reason = rejection ? 'unsupported_health_claim' : 'checks_satisfied';
                this.totals[rejection ? 'rejected' : 'approved']++;
                this.emit('ReviewDecided', wall, t, t.stages[t.stage], r.reason);
                return;
            }
            case 'monitor':
                t.summary = `Fictional inquiry monitoring: ${this.domain.inquiries.length} observed inquiries`;
                return;
            case 'followup':
                if (this.clock.active < (t.notBefore ?? Infinity))
                    throw new WellnessError('followup_too_early');
                if (!this.domain.inquiries.some(q => q.id === t.inquiry) || this.domain.orders.some(o => o.inquiry === t.inquiry))
                    throw new WellnessError('followup_not_abandoned');
                t.summary = 'Fictional unconverted inquiry follow-up prepared locally; no message sent';
                return;
            case 'stockCheck':
                t.summary = `Fictional stock inspection: ${this.domain.lots.filter(l => l.expiresOn <= manila(wall).date).length} expired lots excluded`;
                return;
            case 'inspect':
                if (!o?.returnReceived)
                    throw new WellnessError('return_not_received');
                t.summary = 'Fictional returned units quarantined';
                return;
            case 'supplier':
                t.summary = 'Fictional supplier appointment proposal prepared; no contact made';
                return;
            case 'priorities':
                t.summary = `Fictional priorities: ${this.tasks.filter(x => x.status === 'Escalated').length} unresolved escalations`;
                return;
            case 'report':
                t.summary = `Observed fictional current-run activity: ${this.totals.tasks} tasks; ${this.totals.approved} approved reviews; ${this.totals.rejected} rejected reviews`;
                return;
            case 'escalation':
                t.summary = 'Fictional unresolved exception retained';
                return;
        }
    }
    private finish(t: Task, wall: number) {
        const o = this.order(t), r = this.review(t);
        if (!resolved(r)) {
            t.status = 'Escalated';
            t.reason = 'review_unresolved';
            return;
        }
        if (r.status === 'Rejected') {
            t.status = 'Rejected';
            this.emit('TaskRejected', wall, t);
            return;
        }
        if (t.scenario.kind === 'order' && o?.shipment === 'DeliveryFailed') {
            t.status = 'Waiting';
            t.reason = 'return_review_pending';
            this.enqueue({ scenario: { kind: 'return' }, order: o.id, root: t.id }, wall, t);
            return;
        }
        if (t.scenario.kind === 'order' && o?.method === 'COD') {
            t.status = 'Waiting';
            t.reason = 'cod_reconciliation_pending';
            this.enqueue({ scenario: { kind: 'codReconcile' }, order: o.id, root: t.id }, wall, t);
            return;
        }
        const needsFollowup = (t.scenario.kind === 'monitor' && !!t.inquiry && (!this.cycle || this.cycle.phase === 'active')) || (t.scenario.kind === 'return' && !!o && o.captured > o.refunded);
        if (needsFollowup && this.due.length >= limits.due) {
            t.status = 'Escalated';
            t.reason = 'due_capacity';
            this.emit('Escalated', wall, t, undefined, t.reason);
            return;
        }
        t.status = 'Completed';
        this.totals.completed++;
        this.emit('TaskCompleted', wall, t);
        if (t.scenario.kind === 'monitor' && t.inquiry && (!this.cycle || this.cycle.phase === 'active'))
            this.enqueue({ scenario: { kind: 'followup' }, inquiry: t.inquiry, root: t.id, notBefore: this.clock.active + 30000 }, wall, t);
        if (t.scenario.kind === 'return' && o && o.captured > o.refunded) {
            this.enqueue({ scenario: { kind: 'refund' }, order: o.id, root: t.root! }, wall, t);
            return;
        }
        if (t.root) {
            const parent = this.tasks.find(x => x.id === t.root);
            if (parent?.status === 'Waiting') {
                parent.status = 'Completed';
                parent.reason = 'exception_handled';
                this.totals.completed++;
                this.emit('TaskCompleted', wall, parent, undefined, 'exception_handled_not_sale_credit');
            }
        }
    }
    private cycleBlocker(): 'finishing' | 'waiting_review' | 'waiting_work' | undefined {
        if (this.ownerRequests?.some(r => r.status === 'Pending')) return 'waiting_review';
        if (this.knowledge.snapshot().proposals.some(p=>p.status==='Awaiting Review'))
            return 'waiting_review';
        if (this.due.length || this.tasks.some(t=>!terminal(t)&&t.status!=='Waiting'&&t.status!=='Escalated'))
            return 'finishing';
        if (this.reviews.some(r=>!resolved(r)) || this.domain.orders.some(o=>o.refund?.status==='Proposed'))
            return 'waiting_review';
        if (this.tasks.some(t=>!terminal(t)) || this.domain.lots.some(l=>l.reserved!==0))
            return 'waiting_work';
        const unsettled=this.domain.orders.some(o=>{
            if (o.refund && ['Proposed','Approved'].includes(o.refund.status)) return true;
            if (['AwaitingVerification','Collected','AwaitingRemittance','PaymentException'].includes(o.payment)) return true;
            if (o.status==='Completed') return o.payment!=='Reconciled'||o.returnReviewed;
            if (o.status==='ReviewRejected'||o.status==='Cancelled')
                return o.captured!==o.refunded||o.collected!==0||!['AwaitingHandover','NotRequired'].includes(o.shipment);
            return !o.returnReceived || !['Returned','NotRequired'].includes(o.shipment) ||
                o.captured!==o.refunded || o.collected!==0;
        });
        return unsettled ? 'waiting_work' : undefined;
    }
    get cyclePhase() { return this.cycle?.phase; }
    /** Called only by the persistent single writer, between atomic saves. */
    tickCycle(newRun: () => string, rolloverEnabled = true) {
        this.cycle ??= {number:1,phase:'active'};
        const cycle=this.cycle;
        const wasClosing=cycle.phase==='closing';
        if (wasClosing && !rolloverEnabled && !this.cycleBlocker()) return;
        const before=this.clock.active;
        this.tick();
        if (this.clock.active===before) return;
        if (cycle.phase==='active') {
            if (this.totals.completed<cycleTarget && !this.capacity) return;
            cycle.reason=this.totals.completed>=cycleTarget?'completed_target':'capacity';
        }
        const blocker=this.cycleBlocker();
        cycle.phase=blocker ?? 'closing';
        if (!blocker && wasClosing && rolloverEnabled) {
            const run=newRun();
            if (run===this.domain.run) throw new Error('duplicate_cycle_identity');
            this.domain=openingState(run);
            this.domain.cycleCommands=true;
            this.knowledge.startCycle(run);
            this.tasks=[]; this.reviews=[]; this.due=[]; this.events=[];
            this.sequence=0; this.scenarioSequence=0; this.eventSequence=0;
            this.nextOwnerRequest=60000;
            this.nextSlot=6000; this.capacity=undefined;
            this.totals={tasks:0,requests:0,approved:0,rejected:0,completed:0,skippedSlots:0};
            this.clock.active=0;
            this.clock.resume();
            this.cycle={number:cycle.number+1,phase:'active'};
        }
    }
    tick() {
        const { now, delta, previous } = this.clock.observe();
        if (!delta)
            return;
        for (const request of this.ownerRequests ?? []) {
            if (request.status === 'Pending' && ownerAutoSteps.includes(request.step) && now.wall >= request.created + 3600000) {
                // Eligibility and document version are rechecked by the existing review rules.
                try { this.decideOwner(request, 'Approved', 'Workflow'); }
                catch { /* Keep a stale or ineligible request pending for inspection. */ }
            }
        }
        if (this.clock.active >= this.nextSlot) {
            this.nextSlot += 6000;
            if (this.generation)
                this.generate(now.wall, Boolean(this.cycle && this.cycle.phase !== 'active'));
        }
        const occupied = new Set<EmployeeId>();
        // Oldest work first; at most one stage per role and eight advances per observation.
        for (const t of this.tasks) {
            if (terminal(t) || t.status === 'Waiting' || t.status === 'Escalated')
                continue;
            if (this.ownerRequests?.some(r => r.task === t.id && r.status === 'Pending')) continue;
            const stage = t.stages[t.stage];
            if (!stage)
                continue;
            if (!capable(stage.owner, stage.step)) {
                t.status = 'Escalated';
                t.reason = 'capability_denied';
                this.emit('Escalated', now.wall, t, stage, t.reason);
                continue;
            }
            if (onBreak(stage.owner, now.wall) || onBreak(stage.owner, previous.wall) || occupied.has(stage.owner) || this.tasks.some(other => other !== t && other.started !== undefined && other.stages[other.stage]?.owner === stage.owner))
                continue;
            occupied.add(stage.owner);
            if (t.started === undefined) {
                if (isReview(stage.step)) {
                    if (!this.eligible(t, now.wall)) {
                        t.status = 'Waiting';
                        t.reason = 'review_ineligible';
                        this.emit('Waiting', now.wall, t, stage, t.reason);
                        continue;
                    }
                    const r = this.review(t);
                    r.status = 'AwaitingReview';
                    r.version = this.order(t)?.version;
                    t.status = 'AwaitingReview';
                    this.emit('ReviewReady', now.wall, t, stage);
                    if (this.ownerRequests && (this.clock.active >= this.nextOwnerRequest || ['refundReview','returnReview','paymentReview'].includes(stage.step)) && t.scenario.kind !== 'healthClaim' &&
                        !this.ownerRequests.some(request => request.id === r.id)) {
                        const resolvedRequests = this.ownerRequests.filter(request => request.status !== 'Pending');
                        this.ownerRequests = this.ownerRequests.filter(request => request.status === 'Pending' || resolvedRequests.slice(-199).includes(request));
                        this.ownerRequests.push({id:r.id,run:this.domain.run,task:t.id,order:t.order,employee:stage.owner,
                            kind:t.scenario.kind,step:stage.step,version:r.version,created:now.wall,status:'Pending'});
                        this.nextOwnerRequest = this.clock.active + 60000;
                        t.started = undefined;
                        this.emit('OwnerReviewRequested', now.wall, t, stage);
                        continue;
                    }
                }
                else
                    t.status = 'InProgress';
                t.started = this.clock.active;
                t.work = 0;
                this.knowledge.use(t, stage.step, stage.owner, now.wall);
                this.emit('StageStarted', now.wall, t, stage);
                continue;
            }
            t.work = (t.work ?? 0) + delta;
            if (t.work < 1000)
                continue;
            try {
                this.perform(t, stage.step, now.wall);
                this.knowledge.applied(t, stage.step, stage.owner, now.wall);
                this.emit('StageCompleted', now.wall, t, stage);
                t.stage++;
                t.started = undefined;
                if (t.stage === t.stages.length)
                    this.finish(t, now.wall);
                else {
                    this.emit('HandoverRecorded', now.wall, t, stage, undefined, t.stages[t.stage].owner);
                    t.status = 'Pending';
                }
            }
            catch (error) {
                t.started = undefined;
                const review = this.review(t);
                if (isReview(stage.step) && !resolved(review)) {
                    review.status = 'AwaitingPreparation';
                    review.version = undefined;
                }
                t.reason = error instanceof WellnessError ? error.code : 'internal_rule_failure';
                t.status = t.reason === 'internal_rule_failure' ? 'Escalated' : 'Waiting';
                this.emit(t.status, now.wall, t, stage, t.reason);
            }
        }
        this.knowledge.observe(this.events, this.tasks, now.wall);
        this.prune();
    }
}
