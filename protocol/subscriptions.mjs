/**
 * Subscription Commerce Protocol — Recurring billing lifecycle via VES events
 *
 * Manages the full subscription lifecycle:
 * plan.created → subscription.started → billing.invoiced → billing.paid →
 * subscription.renewed → subscription.upgraded/downgraded → subscription.cancelled
 *
 * Supports trial periods, usage-based metering, prorated plan changes,
 * and dunning (failed payment retries).
 */

import { randomUUID } from 'crypto';

// ─── Plan Management ────────────────────────────────────────────────

export class SubscriptionManager {
  constructor() {
    this.plans = new Map();
    this.subscriptions = new Map();
    this.invoices = new Map();
    this.usage = new Map(); // subscriptionId => { meter: count }
  }

  // ─── Plans ──────────────────────────────────────────────────────────

  async createPlan(ctx, { planId, name, price, currency = 'USDC', interval = 'monthly', trialDays = 0, features = [], usageMeters = [] }) {
    const id = planId || randomUUID();
    const plan = { id, name, price, currency, interval, trialDays, features, usageMeters, active: true, createdAt: new Date().toISOString() };

    await ctx.appendEvent({
      entityType: 'plan',
      entityId: id,
      eventType: 'plan.created',
      payload: plan,
      commandId: `plan.created:${id}`,
    });

    this.plans.set(id, plan);
    return plan;
  }

  // ─── Subscriptions ──────────────────────────────────────────────────

  async subscribe(ctx, { subscriptionId, planId, buyerId, sellerId }) {
    const plan = this.plans.get(planId);
    if (!plan) throw new Error(`Plan ${planId} not found`);

    const id = subscriptionId || randomUUID();
    const now = new Date();
    const hasTrial = plan.trialDays > 0;

    const subscription = {
      id,
      planId,
      planName: plan.name,
      buyerId,
      sellerId,
      status: hasTrial ? 'trialing' : 'active',
      currentPeriodStart: now.toISOString(),
      currentPeriodEnd: this._addInterval(now, hasTrial ? { days: plan.trialDays } : plan.interval).toISOString(),
      trialEnd: hasTrial ? this._addInterval(now, { days: plan.trialDays }).toISOString() : null,
      price: plan.price,
      currency: plan.currency,
      interval: plan.interval,
      billingCycle: 0,
      totalBilled: 0,
      createdAt: now.toISOString(),
    };

    await ctx.appendEvent({
      entityType: 'subscription',
      entityId: id,
      eventType: hasTrial ? 'subscription.trial_started' : 'subscription.started',
      payload: { ...subscription },
      commandId: `subscription.started:${id}`,
    });

    this.subscriptions.set(id, subscription);
    return subscription;
  }

  async activateAfterTrial(ctx, subscriptionId) {
    const sub = this._getSub(subscriptionId);
    if (sub.status !== 'trialing') throw new Error('Not in trial');

    const now = new Date();
    sub.status = 'active';
    sub.currentPeriodStart = now.toISOString();
    sub.currentPeriodEnd = this._addInterval(now, sub.interval).toISOString();

    await ctx.appendEvent({
      entityType: 'subscription',
      entityId: subscriptionId,
      eventType: 'subscription.activated',
      payload: { subscriptionId, activatedAt: now.toISOString() },
      commandId: `subscription.activated:${subscriptionId}`,
    });

    return sub;
  }

  // ─── Billing ────────────────────────────────────────────────────────

  async generateInvoice(ctx, subscriptionId) {
    const sub = this._getSub(subscriptionId);
    if (sub.status !== 'active') throw new Error(`Cannot bill: subscription is ${sub.status}`);

    const invoiceId = randomUUID();
    sub.billingCycle++;

    // Calculate usage charges
    let usageCharges = 0;
    const usageLines = [];
    const plan = this.plans.get(sub.planId);
    if (plan && plan.usageMeters.length > 0) {
      const subUsage = this.usage.get(subscriptionId) || {};
      for (const meter of plan.usageMeters) {
        const qty = subUsage[meter.name] || 0;
        const included = meter.included || 0;
        const overage = Math.max(0, qty - included);
        const charge = overage * (meter.pricePerUnit || 0);
        usageCharges += charge;
        usageLines.push({ meter: meter.name, quantity: qty, included, overage, charge });
      }
    }

    const totalAmount = sub.price + usageCharges;

    const invoice = {
      id: invoiceId,
      subscriptionId,
      billingCycle: sub.billingCycle,
      periodStart: sub.currentPeriodStart,
      periodEnd: sub.currentPeriodEnd,
      baseAmount: sub.price,
      usageCharges,
      usageLines,
      totalAmount,
      currency: sub.currency,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    await ctx.appendEvent({
      entityType: 'invoice',
      entityId: invoiceId,
      eventType: 'billing.invoiced',
      payload: invoice,
      commandId: `billing.invoiced:${invoiceId}`,
    });

    this.invoices.set(invoiceId, invoice);
    return invoice;
  }

  async payInvoice(ctx, invoiceId, { paymentIntentId, txHash }) {
    const invoice = this.invoices.get(invoiceId);
    if (!invoice) throw new Error(`Invoice ${invoiceId} not found`);

    invoice.status = 'paid';
    invoice.paidAt = new Date().toISOString();

    const sub = this._getSub(invoice.subscriptionId);
    sub.totalBilled += invoice.totalAmount;

    await ctx.appendEvent({
      entityType: 'invoice',
      entityId: invoiceId,
      eventType: 'billing.paid',
      payload: { invoiceId, subscriptionId: invoice.subscriptionId, amount: invoice.totalAmount, paymentIntentId, txHash },
      commandId: `billing.paid:${invoiceId}`,
    });

    // Reset usage meters for next period
    this.usage.delete(invoice.subscriptionId);

    return invoice;
  }

  async failPayment(ctx, invoiceId, { reason, retryAt }) {
    const invoice = this.invoices.get(invoiceId);
    if (!invoice) throw new Error(`Invoice ${invoiceId} not found`);

    invoice.status = 'failed';

    await ctx.appendEvent({
      entityType: 'invoice',
      entityId: invoiceId,
      eventType: 'billing.payment_failed',
      payload: { invoiceId, subscriptionId: invoice.subscriptionId, reason, retryAt, attempt: invoice.attempts || 1 },
      commandId: `billing.failed:${invoiceId}:${Date.now()}`,
    });

    return invoice;
  }

  // ─── Renewal ────────────────────────────────────────────────────────

  async renew(ctx, subscriptionId) {
    const sub = this._getSub(subscriptionId);
    if (sub.status !== 'active') throw new Error(`Cannot renew: subscription is ${sub.status}`);

    const now = new Date();
    sub.currentPeriodStart = now.toISOString();
    sub.currentPeriodEnd = this._addInterval(now, sub.interval).toISOString();

    await ctx.appendEvent({
      entityType: 'subscription',
      entityId: subscriptionId,
      eventType: 'subscription.renewed',
      payload: { subscriptionId, periodStart: sub.currentPeriodStart, periodEnd: sub.currentPeriodEnd, cycle: sub.billingCycle },
      commandId: `subscription.renewed:${subscriptionId}:${sub.billingCycle}`,
    });

    return sub;
  }

  // ─── Plan Changes ──────────────────────────────────────────────────

  async changePlan(ctx, subscriptionId, newPlanId) {
    const sub = this._getSub(subscriptionId);
    const oldPlan = this.plans.get(sub.planId);
    const newPlan = this.plans.get(newPlanId);
    if (!newPlan) throw new Error(`Plan ${newPlanId} not found`);

    const isUpgrade = newPlan.price > sub.price;
    const proratedCredit = this._calculateProration(sub);

    sub.planId = newPlanId;
    sub.planName = newPlan.name;
    sub.price = newPlan.price;

    const eventType = isUpgrade ? 'subscription.upgraded' : 'subscription.downgraded';

    await ctx.appendEvent({
      entityType: 'subscription',
      entityId: subscriptionId,
      eventType,
      payload: {
        subscriptionId,
        fromPlan: oldPlan?.name,
        toPlan: newPlan.name,
        fromPrice: oldPlan?.price,
        toPrice: newPlan.price,
        proratedCredit,
        effectiveAt: new Date().toISOString(),
      },
      commandId: `subscription.planchange:${subscriptionId}:${Date.now()}`,
    });

    return { subscription: sub, proratedCredit };
  }

  // ─── Cancellation ──────────────────────────────────────────────────

  async cancel(ctx, subscriptionId, { reason = 'customer_request', immediate = false } = {}) {
    const sub = this._getSub(subscriptionId);

    if (immediate) {
      sub.status = 'cancelled';
    } else {
      sub.status = 'cancel_pending'; // Active until period end
    }

    await ctx.appendEvent({
      entityType: 'subscription',
      entityId: subscriptionId,
      eventType: 'subscription.cancelled',
      payload: { subscriptionId, reason, immediate, effectiveAt: immediate ? new Date().toISOString() : sub.currentPeriodEnd },
      commandId: `subscription.cancelled:${subscriptionId}`,
    });

    return sub;
  }

  // ─── Usage Metering ─────────────────────────────────────────────────

  async recordUsage(ctx, subscriptionId, { meter, quantity = 1 }) {
    const sub = this._getSub(subscriptionId);
    if (!this.usage.has(subscriptionId)) this.usage.set(subscriptionId, {});
    const u = this.usage.get(subscriptionId);
    u[meter] = (u[meter] || 0) + quantity;

    await ctx.appendEvent({
      entityType: 'usage',
      entityId: subscriptionId,
      eventType: 'usage.recorded',
      payload: { subscriptionId, meter, quantity, totalThisPeriod: u[meter] },
      commandId: `usage.recorded:${subscriptionId}:${meter}:${Date.now()}`,
    });

    return u[meter];
  }

  // ─── Getters ────────────────────────────────────────────────────────

  getSubscription(id) { return this.subscriptions.get(id); }
  getPlan(id) { return this.plans.get(id); }
  getInvoice(id) { return this.invoices.get(id); }
  getUsage(subscriptionId) { return this.usage.get(subscriptionId) || {}; }

  _getSub(id) {
    const sub = this.subscriptions.get(id);
    if (!sub) throw new Error(`Subscription ${id} not found`);
    return sub;
  }

  _addInterval(date, interval) {
    const d = new Date(date);
    if (typeof interval === 'object' && interval.days) {
      d.setDate(d.getDate() + interval.days);
    } else if (interval === 'monthly') {
      d.setMonth(d.getMonth() + 1);
    } else if (interval === 'yearly') {
      d.setFullYear(d.getFullYear() + 1);
    } else if (interval === 'weekly') {
      d.setDate(d.getDate() + 7);
    }
    return d;
  }

  _calculateProration(sub) {
    const start = new Date(sub.currentPeriodStart).getTime();
    const end = new Date(sub.currentPeriodEnd).getTime();
    const now = Date.now();
    const elapsed = (now - start) / (end - start);
    const remaining = 1 - Math.min(elapsed, 1);
    return Number((sub.price * remaining).toFixed(2));
  }
}
