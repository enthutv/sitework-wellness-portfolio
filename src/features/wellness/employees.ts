import { manila } from './clock.ts';
export const employees = [
    { id: 'wellness:ceo', name: 'AI CEO', capabilities: ['priorities', 'report', 'escalation', 'reportReview'] },
    { id: 'wellness:secretary', name: 'Executive Secretary', capabilities: ['assign', 'supplier', 'supplierReview'] },
    { id: 'wellness:sales', name: 'Sales & Customer Support', capabilities: ['inquiry', 'monitor', 'followup', 'customerReview'] },
    { id: 'wellness:orders', name: 'Order Processing', capabilities: ['create', 'confirm', 'complete'] },
    { id: 'wellness:inventory', name: 'Inventory', capabilities: ['reserve', 'stockCheck', 'inspect', 'stockReview'] },
    { id: 'wellness:fulfillment', name: 'Fulfillment & Delivery', capabilities: ['handover', 'transit', 'outbound', 'deliver', 'returnTransit', 'receiveReturn'] },
    { id: 'wellness:finance', name: 'Finance', capabilities: ['claim', 'verify', 'codEligibility', 'collect', 'remit', 'reconcile', 'proposeRefund', 'settleRefund', 'paymentReview'] },
    { id: 'wellness:quality', name: 'Quality & Compliance', capabilities: ['orderReview', 'returnReview', 'refundReview'] },
] as const;
export type EmployeeId = typeof employees[number]['id'];
export type Capability = typeof employees[number]['capabilities'][number];
export function capable(id: EmployeeId, step: Capability) { return employees.find(e => e.id === id)?.capabilities.some(c => c === step) ?? false; }
export function onBreak(id: EmployeeId, wall: number) { const index = employees.findIndex(e => e.id === id); const time = manila(wall); const seconds = time.minute * 60 + time.second; return seconds >= index * 7 * 60 && seconds < index * 7 * 60 + 120; }
