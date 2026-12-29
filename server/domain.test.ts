import { describe, expect, it } from 'vitest';
import { addWorkingDays, isDate, listOrder, transition, workQueue, type Order } from './domain';
const base: Order = {
  reference: 'PT-1001', email: 'test@example.com', service: 'FINGERPRINT',
  receivedAt: '2027-01-08', stage: 'RECEIVED', stageSince: '2027-01-08',
  neededBy: null, heldFrom: null, holdReason: null
};
describe('working-day targets', () => {
  it('starts on the next weekday and skips weekends', () => {
    expect(addWorkingDays('2027-01-08', 3)).toBe('2027-01-13');
    expect(addWorkingDays('2027-01-09', 1)).toBe('2027-01-11');
    expect(addWorkingDays('2027-01-11', 10)).toBe('2027-01-25');
  });
  it('rejects invalid dates', () => {
    expect(isDate('2027-02-30')).toBe(false);
    expect(() => addWorkingDays('invalid', 1)).toThrow();
  });
  it('treats due today and the next two workdays as at risk', () => {
    expect(listOrder(base, '2027-01-11').urgency).toBe('at-risk');
    expect(listOrder(base, '2027-01-13').urgency).toBe('at-risk');
    expect(listOrder(base, '2027-01-14').urgency).toBe('late');
    expect(listOrder({ ...base, stage: 'DELIVERED' }, '2027-01-14').urgency).toBe('delivered');
  });
  it('keeps held orders subject to their original target', () => {
    expect(listOrder({ ...base, stage: 'ON_HOLD', heldFrom: 'RECEIVED', holdReason: 'Waiting' }, '2027-01-14').urgency).toBe('late');
  });
});
describe('stage transitions', () => {
  it('advances exactly one step and rejects terminal or held orders', () => {
    expect(transition(base, 'advance').order.stage).toBe('DOCUMENTS_CHECKED');
    expect(() => transition({ ...base, stage: 'DELIVERED' }, 'advance')).toThrow();
    expect(() => transition({ ...base, stage: 'ON_HOLD' }, 'advance')).toThrow();
    expect(() => transition(base, 'set-stage')).toThrow();
  });
  it('requires a reason and restores the previous stage', () => {
    const submitted = { ...base, stage: 'SUBMITTED' as const };
    expect(() => transition(submitted, 'hold', '  ')).toThrow();
    const held = transition(submitted, 'hold', ' Missing scan ').order;
    expect(held.heldFrom).toBe('SUBMITTED');
    expect(held.holdReason).toBe('Missing scan');
    expect(() => transition(held, 'hold', 'again')).toThrow();
    expect(transition(held, 'resume').order).toMatchObject({ stage: 'SUBMITTED', heldFrom: null, holdReason: null });
    expect(() => transition(base, 'resume')).toThrow();
    expect(() => transition({ ...base, stage: 'DELIVERED' }, 'hold', 'reason')).toThrow();
  });
});
describe('daily queue', () => {
  it('excludes held and delivered orders and prioritizes urgency then earliest need date', () => {
    const orders = [
      { ...base, reference: 'A', receivedAt: '2027-01-04' },
      { ...base, reference: 'B', receivedAt: '2027-01-04', neededBy: '2027-01-05' },
      { ...base, reference: 'C', stage: 'ON_HOLD' as const },
      { ...base, reference: 'D', stage: 'DELIVERED' as const },
      { ...base, reference: 'E' }
    ].map(o => listOrder(o, '2027-01-11'));
    expect(workQueue(orders).map(o => o.reference)).toEqual(['B', 'A', 'E']);
    expect(workQueue(Array.from({ length: 15 }, (_, i) => ({ ...orders[0], reference: String(i) })))).toHaveLength(10);
  });
});
