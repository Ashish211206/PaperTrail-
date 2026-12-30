export const STAGES = ['RECEIVED', 'DOCUMENTS_CHECKED', 'SUBMITTED', 'ISSUED', 'DELIVERED'] as const;
export type Stage = typeof STAGES[number];
export type OrderStage = Stage | 'ON_HOLD';
export const TARGETS = { POLICE_CERT: 10, APOSTILLE: 7, FINGERPRINT: 3 } as const;
export type Service = keyof typeof TARGETS;
export const STAGE_LABELS: Record<OrderStage, string> = {
  RECEIVED: 'Received', DOCUMENTS_CHECKED: 'Documents checked', SUBMITTED: 'Submitted',
  ISSUED: 'Issued', DELIVERED: 'Delivered', ON_HOLD: 'On hold'
};
export const SERVICE_LABELS: Record<Service, string> = {
  POLICE_CERT: 'Police certificate', APOSTILLE: 'Apostille', FINGERPRINT: 'Fingerprinting'
};
export interface Order {
  reference: string;
  email: string;
  service: Service;
  receivedAt: string;
  stage: OrderStage;
  stageSince: string;
  neededBy: string | null;
  heldFrom: Stage | null;
  holdReason: string | null;
}
export interface History {
  id: number;
  reference: string;
  action: string;
  detail: string;
  actor: string;
  changedAt: string;
}
export type Urgency = 'late' | 'at-risk' | 'on-track' | 'delivered';
export type ListedOrder = Order & { dueDate: string; urgency: Urgency };

export function isDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}
const configuredToday = process.env.PAPERTRAIL_TODAY || '2027-01-11';
if (!isDate(configuredToday)) throw new Error('PAPERTRAIL_TODAY must be a real YYYY-MM-DD date.');
export const TODAY = configuredToday;
export function addWorkingDays(start: string, count: number): string {
  if (!isDate(start) || !Number.isInteger(count) || count < 0) throw new Error('Invalid working-day input');
  const d = new Date(start + 'T00:00:00Z');
  while (count > 0) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (d.getUTCDay() !== 0 && d.getUTCDay() !== 6) count--;
  }
  return d.toISOString().slice(0, 10);
}
export function listOrder(order: Order, today = TODAY): ListedOrder {
  const dueDate = addWorkingDays(order.receivedAt, TARGETS[order.service]);
  const urgency: Urgency = order.stage === 'DELIVERED' ? 'delivered'
    : dueDate < today ? 'late'
    : dueDate <= addWorkingDays(today, 2) ? 'at-risk' : 'on-track';
  return { ...order, dueDate, urgency };
}
export function nextStage(order: Order): Stage | null {
  if (order.stage === 'ON_HOLD') return null;
  return STAGES[STAGES.indexOf(order.stage) + 1] ?? null;
}
export function transition(order: Order, action: string, reason?: string): { order: Order; detail: string } {
  if (action === 'advance') {
    const next = nextStage(order);
    if (!next) throw new Error('This order cannot advance from its current stage.');
    return { order: { ...order, stage: next, heldFrom: null, holdReason: null },
      detail: STAGE_LABELS[order.stage] + ' → ' + STAGE_LABELS[next] };
  }
  if (action === 'hold') {
    if (order.stage === 'DELIVERED' || order.stage === 'ON_HOLD') throw new Error('This order cannot be put on hold.');
    if (typeof reason !== 'string' || !reason.trim() || reason.trim().length > 500) throw new Error('A hold reason of 1–500 characters is required.');
    return { order: { ...order, stage: 'ON_HOLD', heldFrom: order.stage, holdReason: reason.trim() },
      detail: STAGE_LABELS[order.stage] + ' → On hold: ' + reason.trim() };
  }
  if (action === 'resume') {
    if (order.stage !== 'ON_HOLD' || !order.heldFrom || order.heldFrom === 'DELIVERED') throw new Error('This order is not on hold.');
    return { order: { ...order, stage: order.heldFrom, heldFrom: null, holdReason: null },
      detail: 'On hold → ' + STAGE_LABELS[order.heldFrom] };
  }
  throw new Error('Unknown action.');
}

// Holds need a decision before work can resume, so they are excluded from the work queue.
export function workQueue(orders: ListedOrder[]): ListedOrder[] {
  const deadline = (o: ListedOrder) => o.neededBy && o.neededBy < o.dueDate ? o.neededBy : o.dueDate;
  const weight: Record<Urgency, number> = { late: 0, 'at-risk': 1, 'on-track': 2, delivered: 3 };
  return orders.filter(o => o.stage !== 'DELIVERED' && o.stage !== 'ON_HOLD')
    .sort((a, b) => weight[a.urgency] - weight[b.urgency]
      || deadline(a).localeCompare(deadline(b))
      || a.dueDate.localeCompare(b.dueDate) || a.reference.localeCompare(b.reference))
    .slice(0, 10);
}
