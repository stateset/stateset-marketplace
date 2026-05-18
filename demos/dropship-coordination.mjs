#!/usr/bin/env node

/**
 * StateSet Marketplace — Dropship Coordination Demo
 *
 * Multi-party dropship scenario with 4 agents:
 * 1. Customer agent places an order with the marketplace merchant
 * 2. Merchant agent (storefront, no inventory) lists product and manages the sale
 * 3. Supplier agent (manufacturer/warehouse) fulfills the product
 * 4. Fulfillment agent ships direct-to-customer (bypassing merchant)
 *
 * Financial flow:
 *   Customer --($89.99)--> Merchant Escrow
 *   Merchant --($45.00)--> Supplier
 *   Merchant keeps $44.99 margin on escrow release
 *
 * Provenance chain tracks chain-of-custody from factory to doorstep.
 *
 * Run: node demos/dropship-coordination.mjs
 */

import { randomUUID } from 'crypto';
import { createAgentContext, isSequencerAvailable } from '../protocol/sequencer-client.mjs';
import * as events from '../protocol/events.mjs';
import { EscrowManager } from '../protocol/escrow.mjs';
import { PaymentManager, createPaymentIntent } from '../protocol/payments.mjs';
import { FulfillmentManager } from '../protocol/fulfillment.mjs';

// ─── Colors ──────────────────────────────────────────────────────────────────
const CYAN    = '\x1b[36m';
const GREEN   = '\x1b[32m';
const YELLOW  = '\x1b[33m';
const MAGENTA = '\x1b[35m';
const RED     = '\x1b[31m';
const BLUE    = '\x1b[34m';
const DIM     = '\x1b[2m';
const RESET   = '\x1b[0m';
const BOLD    = '\x1b[1m';

function log(agent, msg) {
  const colors = {
    customer:    CYAN,
    merchant:    GREEN,
    supplier:    MAGENTA,
    fulfillment: YELLOW,
    system:      DIM,
  };
  const color = colors[agent] || DIM;
  console.log(`${color}[${agent.toUpperCase().padEnd(12)}]${RESET} ${msg}`);
}

function header(text) {
  console.log(`\n${BOLD}${'='.repeat(60)}${RESET}`);
  console.log(`${BOLD}  ${text}${RESET}`);
  console.log(`${BOLD}${'='.repeat(60)}${RESET}\n`);
}

function eventLine(entityType, eventType, extra = '') {
  console.log(`${DIM}  -> VES Event: ${eventType} (${entityType}) ${extra}${RESET}`);
}

// ─── Provenance Tracker ──────────────────────────────────────────────────────
class ProvenanceTracker {
  constructor() {
    this.chain = [];
  }

  async recordHandoff(ctx, { productId, from, to, location, action, metadata = {} }) {
    const entry = {
      seq: this.chain.length + 1,
      productId,
      from,
      to,
      location,
      action,
      timestamp: new Date().toISOString(),
      ...metadata,
    };

    await ctx.appendEvent({
      entityType: 'provenance',
      entityId: productId,
      eventType: `provenance.${action}`,
      payload: entry,
      commandId: `provenance.${action}:${productId}:${entry.seq}`,
    });

    this.chain.push(entry);
    return entry;
  }

  printChain() {
    console.log(`\n${BOLD}${BLUE}  Chain of Custody (${this.chain.length} handoffs):${RESET}`);
    for (const entry of this.chain) {
      const arrow = entry.seq === this.chain.length ? '  *' : '  |';
      console.log(`${BLUE}${arrow} [${entry.seq}] ${entry.action.toUpperCase().padEnd(18)} ${entry.from} -> ${entry.to}${RESET}`);
      console.log(`${DIM}${arrow}     Location: ${entry.location}${RESET}`);
      console.log(`${DIM}${arrow}     Time:     ${entry.timestamp}${RESET}`);
    }
  }
}

async function main() {
  // ─── Detect sequencer mode ──────────────────────────────────────────
  const live = await isSequencerAvailable();
  const MODE = live ? `${GREEN}LIVE${RESET}` : `${YELLOW}LOCAL${RESET}`;

  header(`StateSet Marketplace -- Dropship Coordination Demo [${MODE}]`);

  // ─── Shared identifiers ─────────────────────────────────────────────
  const tenantId = randomUUID();
  const storeId  = randomUUID();

  // ─── Phase 1: Initialize 4 Agents ──────────────────────────────────
  header('Phase 1 -- Initialize Agents');

  const customerCtx = await createAgentContext({
    agentId: `customer-alice-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  const merchantCtx = await createAgentContext({
    agentId: `merchant-dropship-co-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  const supplierCtx = await createAgentContext({
    agentId: `supplier-factory-direct-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  const fulfillmentCtx = await createAgentContext({
    agentId: `fulfillment-express-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  log('system', `Mode:        ${live ? 'LIVE (VES sequencer connected)' : 'LOCAL (in-memory events)'}`);
  log('system', `Tenant:      ${tenantId.slice(0, 8)}...`);
  log('system', `Store:       ${storeId.slice(0, 8)}...`);
  log('system', `Agents initialized:`);
  log('system', `  Customer:    Alice (${customerCtx.agentId})`);
  log('system', `  Merchant:    DropShip Co (${merchantCtx.agentId})`);
  log('system', `  Supplier:    Factory Direct (${supplierCtx.agentId})`);
  log('system', `  Fulfillment: Express Logistics (${fulfillmentCtx.agentId})`);

  // ─── Protocol managers ──────────────────────────────────────────────
  const escrowManager     = new EscrowManager();
  const paymentManager    = new PaymentManager();
  const fulfillmentManager = new FulfillmentManager();
  const provenance        = new ProvenanceTracker();

  // ─── Product & Pricing ──────────────────────────────────────────────
  const RETAIL_PRICE    = 89.99;   // Customer pays this
  const SUPPLIER_COST   = 45.00;   // Merchant pays supplier
  const MERCHANT_MARGIN = RETAIL_PRICE - SUPPLIER_COST;  // $44.99

  const PRODUCT = {
    sku: 'WL-EARBUDS-PRO',
    title: 'Wireless Earbuds Pro -- Active Noise Cancellation',
    category: 'electronics/audio',
    weight: 0.15,  // kg
  };

  const CUSTOMER_ADDRESS = {
    name: 'Alice Johnson',
    street: '742 Evergreen Terrace',
    city: 'Springfield',
    state: 'IL',
    zip: '62704',
    country: 'US',
  };

  const SUPPLIER_WAREHOUSE = 'WH-FACTORY-SZ-001';  // Shenzhen factory warehouse
  const productId = randomUUID();  // Unique product instance for provenance

  // ─── Phase 2: Merchant Lists Product ───────────────────────────────
  header('Phase 2 -- Merchant Lists Product (Dropship, No Inventory)');

  const listingId = randomUUID();
  await events.listingCreated(merchantCtx, {
    listingId,
    title: PRODUCT.title,
    description: 'Ships direct from manufacturer. 1-year warranty included.',
    price: RETAIL_PRICE,
    quantity: 500,
    category: PRODUCT.category,
  });

  log('merchant', `Listed "${PRODUCT.title}" at $${RETAIL_PRICE.toFixed(2)}`);
  log('merchant', `${DIM}  Supplier cost: $${SUPPLIER_COST.toFixed(2)} | Margin: $${MERCHANT_MARGIN.toFixed(2)} (${((MERCHANT_MARGIN / RETAIL_PRICE) * 100).toFixed(1)}%)${RESET}`);
  eventLine('listing', 'listing.created');

  // Provenance: product origin registered
  await provenance.recordHandoff(merchantCtx, {
    productId,
    from: 'manufacturer',
    to: supplierCtx.agentId,
    location: 'Shenzhen Factory, CN',
    action: 'manufactured',
    metadata: { sku: PRODUCT.sku, batchId: `BATCH-${randomUUID().slice(0, 6).toUpperCase()}` },
  });
  log('merchant', `Provenance origin registered for ${PRODUCT.sku}`);
  eventLine('provenance', 'provenance.manufactured');

  if (live) {
    await merchantCtx.push();
    log('system', `${DIM}Pushed merchant events to sequencer${RESET}`);
  }

  // ─── Phase 3: Customer Places Order ────────────────────────────────
  header('Phase 3 -- Customer Places Order with Merchant');

  const customerOrderId = randomUUID();
  await events.orderCreated(customerCtx, {
    orderId: customerOrderId,
    listingId,
    sellerId: merchantCtx.agentId,
    quantity: 1,
    totalAmount: RETAIL_PRICE,
    shippingAddress: CUSTOMER_ADDRESS,
  });

  log('customer', `Order placed: ${customerOrderId.slice(0, 8)}... for "${PRODUCT.title}"`);
  log('customer', `Total: $${RETAIL_PRICE.toFixed(2)} | Ship to: ${CUSTOMER_ADDRESS.city}, ${CUSTOMER_ADDRESS.state}`);
  eventLine('order', 'order.created');

  if (live) {
    await customerCtx.push();
    log('system', `${DIM}Pushed customer order events to sequencer${RESET}`);
  }

  // ─── Phase 4: Customer -> Merchant Escrow ($89.99) ─────────────────
  header('Phase 4 -- x402 Payment: Customer -> Merchant Escrow ($89.99)');

  // Create escrow for customer payment
  const customerWallet = `0x${randomUUID().replace(/-/g, '').slice(0, 40)}`;
  const merchantWallet = `0x${randomUUID().replace(/-/g, '').slice(0, 40)}`;

  const { escrowId: customerEscrowId } = await escrowManager.create(customerCtx, {
    orderId: customerOrderId,
    amount: RETAIL_PRICE,
    buyerId: customerCtx.agentId,
    sellerId: merchantCtx.agentId,
    conditions: ['shipped', 'delivered'],
  });
  log('system', `Customer escrow created: ${customerEscrowId.slice(0, 8)}... -- $${RETAIL_PRICE.toFixed(2)} held`);
  eventLine('escrow', 'escrow.created');

  // x402 payment intent: customer -> merchant
  const customerIntent = await paymentManager.createIntent(customerCtx, {
    payerAddress: customerWallet,
    payeeAddress: merchantWallet,
    amount: RETAIL_PRICE,
    asset: 'USDC',
    orderId: customerOrderId,
  });
  log('customer', `x402 intent signed: ${customerIntent.id.slice(0, 8)}... ($${RETAIL_PRICE.toFixed(2)} USDC)`);
  eventLine('payment', 'payment.intent_signed');

  // Merchant verifies payment
  await paymentManager.verifyIntent(merchantCtx, customerIntent.id);
  log('merchant', `Payment intent verified`);
  eventLine('payment', 'payment.verified');

  // Simulate settlement
  const customerTxHash = `0x${randomUUID().replace(/-/g, '')}`;
  await paymentManager.recordSettlement(merchantCtx, customerIntent.id, {
    txHash: customerTxHash,
    blockNumber: 1001,
    fee: 0,
  });
  log('system', `${GREEN}Customer payment settled on-chain: ${customerTxHash.slice(0, 14)}...${RESET}`);
  eventLine('payment', 'payment.settled');

  // Fund the order
  await events.orderFunded(customerCtx, customerOrderId, {
    escrowId: customerEscrowId,
    paymentMethod: 'x402',
    txHash: customerTxHash,
  });
  log('customer', `Order funded via x402`);
  eventLine('order', 'order.funded');

  if (live) {
    await customerCtx.push();
    await merchantCtx.push();
    log('system', `${DIM}Pushed payment events to sequencer${RESET}`);
  }

  // ─── Phase 5: Merchant -> Supplier Downstream Order ────────────────
  header('Phase 5 -- Merchant Creates Downstream Order with Supplier');

  const supplierOrderId = randomUUID();
  await events.orderCreated(merchantCtx, {
    orderId: supplierOrderId,
    listingId,
    sellerId: supplierCtx.agentId,
    quantity: 1,
    totalAmount: SUPPLIER_COST,
    shippingAddress: CUSTOMER_ADDRESS,  // Ship direct to customer
  });

  log('merchant', `Downstream order created: ${supplierOrderId.slice(0, 8)}... with supplier`);
  log('merchant', `Amount: $${SUPPLIER_COST.toFixed(2)} | Direct ship to: ${CUSTOMER_ADDRESS.name}`);
  eventLine('order', 'order.created', '(downstream)');

  // Link downstream order to customer order
  await merchantCtx.appendEvent({
    entityType: 'order',
    entityId: customerOrderId,
    eventType: 'order.downstream_linked',
    payload: {
      customerOrderId,
      supplierOrderId,
      supplierId: supplierCtx.agentId,
      supplierCost: SUPPLIER_COST,
      merchantMargin: MERCHANT_MARGIN,
    },
    commandId: `order.downstream_linked:${customerOrderId}:${supplierOrderId}`,
  });
  log('merchant', `Orders linked: customer ${customerOrderId.slice(0, 8)} <-> supplier ${supplierOrderId.slice(0, 8)}`);
  eventLine('order', 'order.downstream_linked');

  if (live) {
    await merchantCtx.push();
    log('system', `${DIM}Pushed downstream order events to sequencer${RESET}`);
  }

  // ─── Phase 6: Merchant -> Supplier Payment ($45.00) ────────────────
  header('Phase 6 -- x402 Payment: Merchant -> Supplier ($45.00)');

  const supplierWallet = `0x${randomUUID().replace(/-/g, '').slice(0, 40)}`;

  const supplierIntent = await paymentManager.createIntent(merchantCtx, {
    payerAddress: merchantWallet,
    payeeAddress: supplierWallet,
    amount: SUPPLIER_COST,
    asset: 'USDC',
    orderId: supplierOrderId,
  });
  log('merchant', `x402 intent signed: ${supplierIntent.id.slice(0, 8)}... ($${SUPPLIER_COST.toFixed(2)} USDC)`);
  eventLine('payment', 'payment.intent_signed');

  // Supplier verifies payment
  await paymentManager.verifyIntent(supplierCtx, supplierIntent.id);
  log('supplier', `Payment intent verified`);
  eventLine('payment', 'payment.verified');

  // Simulate settlement
  const supplierTxHash = `0x${randomUUID().replace(/-/g, '')}`;
  await paymentManager.recordSettlement(supplierCtx, supplierIntent.id, {
    txHash: supplierTxHash,
    blockNumber: 1002,
    fee: 0,
  });
  log('system', `${GREEN}Supplier payment settled on-chain: ${supplierTxHash.slice(0, 14)}...${RESET}`);
  eventLine('payment', 'payment.settled');

  // Fund the downstream order
  await events.orderFunded(merchantCtx, supplierOrderId, {
    escrowId: 'direct-payment',
    paymentMethod: 'x402',
    txHash: supplierTxHash,
  });
  log('merchant', `Downstream order funded via x402`);
  eventLine('order', 'order.funded', '(downstream)');

  if (live) {
    await merchantCtx.push();
    await supplierCtx.push();
    log('system', `${DIM}Pushed supplier payment events to sequencer${RESET}`);
  }

  // ─── Phase 7: Supplier Hands Off to Fulfillment Agent ──────────────
  header('Phase 7 -- Supplier Hands Off to Fulfillment Agent');

  // Supplier acknowledges the order
  await supplierCtx.appendEvent({
    entityType: 'order',
    entityId: supplierOrderId,
    eventType: 'order.accepted',
    payload: {
      orderId: supplierOrderId,
      acceptedBy: supplierCtx.agentId,
      estimatedShipDate: new Date(Date.now() + 1 * 24 * 60 * 60 * 1000).toISOString(),
    },
    commandId: `order.accepted:${supplierOrderId}`,
  });
  log('supplier', `Order accepted, preparing for handoff`);
  eventLine('order', 'order.accepted');

  // Provenance: supplier warehouse receives allocation
  await provenance.recordHandoff(supplierCtx, {
    productId,
    from: supplierCtx.agentId,
    to: 'quality-control',
    location: `${SUPPLIER_WAREHOUSE} (Shenzhen, CN)`,
    action: 'inspected',
    metadata: { qcResult: 'PASS', inspectorId: 'QC-2847' },
  });
  log('supplier', `Quality control passed at ${SUPPLIER_WAREHOUSE}`);
  eventLine('provenance', 'provenance.inspected');

  // Supplier hands off to fulfillment agent
  await supplierCtx.appendEvent({
    entityType: 'fulfillment',
    entityId: supplierOrderId,
    eventType: 'fulfillment.handoff_initiated',
    payload: {
      orderId: supplierOrderId,
      fromAgent: supplierCtx.agentId,
      toAgent: fulfillmentCtx.agentId,
      warehouseId: SUPPLIER_WAREHOUSE,
      items: [{ sku: PRODUCT.sku, name: PRODUCT.title, quantity: 1, weight: PRODUCT.weight }],
      shipTo: CUSTOMER_ADDRESS,
    },
    commandId: `fulfillment.handoff:${supplierOrderId}`,
  });
  log('supplier', `Handoff initiated to fulfillment agent`);
  eventLine('fulfillment', 'fulfillment.handoff_initiated');

  // Provenance: custody transfer supplier -> fulfillment
  await provenance.recordHandoff(supplierCtx, {
    productId,
    from: supplierCtx.agentId,
    to: fulfillmentCtx.agentId,
    location: `${SUPPLIER_WAREHOUSE} Shipping Dock`,
    action: 'custody_transferred',
    metadata: { handoffRef: `HO-${randomUUID().slice(0, 6).toUpperCase()}` },
  });
  log('supplier', `Custody transferred to fulfillment agent`);
  eventLine('provenance', 'provenance.custody_transferred');

  if (live) {
    await supplierCtx.push();
    log('system', `${DIM}Pushed supplier handoff events to sequencer${RESET}`);
  }

  // ─── Phase 8: Fulfillment Ships Direct to Customer ─────────────────
  header('Phase 8 -- Fulfillment Ships Direct to Customer');

  const items = [{ sku: PRODUCT.sku, name: PRODUCT.title, quantity: 1, weight: PRODUCT.weight }];

  // Fulfillment accepts handoff
  await fulfillmentCtx.appendEvent({
    entityType: 'fulfillment',
    entityId: supplierOrderId,
    eventType: 'fulfillment.handoff_accepted',
    payload: {
      orderId: supplierOrderId,
      acceptedBy: fulfillmentCtx.agentId,
      fromAgent: supplierCtx.agentId,
      warehouseId: SUPPLIER_WAREHOUSE,
    },
    commandId: `fulfillment.handoff_accepted:${supplierOrderId}`,
  });
  log('fulfillment', `Handoff accepted from supplier`);
  eventLine('fulfillment', 'fulfillment.handoff_accepted');

  // Pick, pack, ship using FulfillmentManager
  await fulfillmentManager.initiate(fulfillmentCtx, supplierOrderId, {
    warehouseId: SUPPLIER_WAREHOUSE,
    items,
    sellerId: supplierCtx.agentId,
  });
  log('fulfillment', `Fulfillment initiated at ${SUPPLIER_WAREHOUSE}`);
  eventLine('fulfillment', 'fulfillment.initiated');

  await fulfillmentManager.pick(fulfillmentCtx, supplierOrderId);
  log('fulfillment', `Items picked from warehouse`);
  eventLine('fulfillment', 'fulfillment.picked');

  await fulfillmentManager.pack(fulfillmentCtx, supplierOrderId, {
    packageWeight: PRODUCT.weight,
    dimensions: { length: 6, width: 5, height: 3, unit: 'in' },
  });
  log('fulfillment', `Package packed (${PRODUCT.weight}kg)`);
  eventLine('fulfillment', 'fulfillment.packed');

  const carrier = 'DHL Express';
  const trackingNumber = `DHL-${randomUUID().slice(0, 12).toUpperCase()}`;
  const estimatedDelivery = new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString();
  await fulfillmentManager.ship(fulfillmentCtx, supplierOrderId, {
    carrier,
    trackingNumber,
    estimatedDelivery,
  });
  log('fulfillment', `Shipped via ${carrier} -- tracking: ${trackingNumber}`);
  log('fulfillment', `${DIM}  Direct to: ${CUSTOMER_ADDRESS.name}, ${CUSTOMER_ADDRESS.city}, ${CUSTOMER_ADDRESS.state}${RESET}`);
  log('fulfillment', `${DIM}  Note: Package does NOT route through merchant${RESET}`);
  eventLine('fulfillment', 'fulfillment.shipped');

  // Provenance: in transit
  await provenance.recordHandoff(fulfillmentCtx, {
    productId,
    from: fulfillmentCtx.agentId,
    to: carrier,
    location: `${SUPPLIER_WAREHOUSE} -> International Transit`,
    action: 'shipped',
    metadata: { carrier, trackingNumber, estimatedDelivery },
  });
  log('fulfillment', `Provenance: shipped via ${carrier}`);
  eventLine('provenance', 'provenance.shipped');

  // Notify merchant that downstream order has shipped
  await events.orderShipped(merchantCtx, customerOrderId, {
    trackingNumber,
    carrier,
    shippedBy: fulfillmentCtx.agentId,
  });
  log('merchant', `Notified: customer order shipped (tracking: ${trackingNumber})`);
  eventLine('order', 'order.shipped');

  // Fulfill "shipped" condition on customer escrow
  await escrowManager.fulfillCondition(fulfillmentCtx, customerEscrowId, 'shipped', {
    trackingNumber,
    carrier,
  });
  log('system', `Customer escrow condition "shipped" fulfilled`);
  eventLine('escrow', 'escrow.condition_met');

  if (live) {
    await fulfillmentCtx.push();
    await merchantCtx.push();
    log('system', `${DIM}Pushed fulfillment events to sequencer${RESET}`);
  }

  // ─── Phase 9: Provenance -- Transit Checkpoints ────────────────────
  header('Phase 9 -- Provenance: Transit Checkpoints');

  // Simulate transit checkpoints
  await provenance.recordHandoff(fulfillmentCtx, {
    productId,
    from: carrier,
    to: 'customs-cn',
    location: 'Shenzhen Bao\'an International Airport, CN',
    action: 'customs_export',
    metadata: { clearanceRef: 'CN-EXP-884721' },
  });
  log('fulfillment', `Provenance: export customs cleared (Shenzhen)`);
  eventLine('provenance', 'provenance.customs_export');

  await provenance.recordHandoff(fulfillmentCtx, {
    productId,
    from: 'customs-cn',
    to: 'customs-us',
    location: 'Los Angeles International Airport, US',
    action: 'customs_import',
    metadata: { clearanceRef: 'US-IMP-331982' },
  });
  log('fulfillment', `Provenance: import customs cleared (Los Angeles)`);
  eventLine('provenance', 'provenance.customs_import');

  await provenance.recordHandoff(fulfillmentCtx, {
    productId,
    from: 'customs-us',
    to: `${carrier}-local`,
    location: 'DHL Springfield Distribution Center, IL',
    action: 'local_delivery',
    metadata: { sortFacility: 'SPR-IL-003' },
  });
  log('fulfillment', `Provenance: arrived at local distribution center`);
  eventLine('provenance', 'provenance.local_delivery');

  if (live) {
    await fulfillmentCtx.push();
    log('system', `${DIM}Pushed transit provenance events to sequencer${RESET}`);
  }

  // ─── Phase 10: Delivery Confirmation + Escrow Release ──────────────
  header('Phase 10 -- Delivery Confirmation + Escrow Release');

  // Fulfillment delivers
  await fulfillmentManager.deliver(fulfillmentCtx, supplierOrderId, {
    signedBy: 'Alice Johnson',
    photoHash: `0x${randomUUID().replace(/-/g, '').slice(0, 16)}...delivery-proof`,
  });
  log('fulfillment', `Delivery confirmed -- signed by: Alice Johnson`);
  eventLine('fulfillment', 'fulfillment.delivered');

  // Provenance: delivered to customer
  await provenance.recordHandoff(fulfillmentCtx, {
    productId,
    from: `${carrier}-local`,
    to: customerCtx.agentId,
    location: `${CUSTOMER_ADDRESS.street}, ${CUSTOMER_ADDRESS.city}, ${CUSTOMER_ADDRESS.state}`,
    action: 'delivered',
    metadata: { signedBy: 'Alice Johnson' },
  });
  log('fulfillment', `Provenance: delivered to customer doorstep`);
  eventLine('provenance', 'provenance.delivered');

  // Customer confirms delivery
  const deliveredCondition = await escrowManager.fulfillCondition(fulfillmentCtx, customerEscrowId, 'delivered', {
    signedBy: 'Alice Johnson',
  });
  log('system', `Customer escrow condition "delivered" fulfilled`);
  eventLine('escrow', 'escrow.condition_met');

  if (deliveredCondition.allConditionsMet) {
    log('system', `${GREEN}All customer escrow conditions met -- funds ready for release${RESET}`);
  }

  await events.orderDelivered(customerCtx, customerOrderId, {
    deliveryProof: `confirmed-by-${customerCtx.agentId}`,
  });
  log('customer', `Delivery confirmed`);
  eventLine('order', 'order.delivered');

  // Release customer escrow -> merchant gets $89.99
  const releaseResult = await escrowManager.release(customerCtx, customerEscrowId);
  log('system', `${GREEN}Customer escrow released: $${releaseResult.amount.toFixed(2)} -> Merchant (DropShip Co)${RESET}`);
  log('system', `${GREEN}  Merchant net profit: $${MERCHANT_MARGIN.toFixed(2)} ($${RETAIL_PRICE.toFixed(2)} - $${SUPPLIER_COST.toFixed(2)} supplier cost)${RESET}`);
  eventLine('escrow', 'escrow.released');

  // Complete both orders
  const customerReleaseTx = `0x${randomUUID().replace(/-/g, '')}`;
  await events.orderCompleted(customerCtx, customerOrderId, {
    escrowReleaseTx: customerReleaseTx,
  });
  log('customer', `Customer order completed`);
  eventLine('order', 'order.completed');

  await events.orderCompleted(merchantCtx, supplierOrderId, {
    escrowReleaseTx: `direct-settlement-${supplierTxHash.slice(0, 12)}`,
  });
  log('merchant', `Supplier order completed`);
  eventLine('order', 'order.completed', '(downstream)');

  if (live) {
    await customerCtx.push();
    await fulfillmentCtx.push();
    await merchantCtx.push();
    log('system', `${DIM}Pushed delivery + escrow release events to sequencer${RESET}`);
  }

  // ─── Phase 11: Reviews ─────────────────────────────────────────────
  header('Phase 11 -- Reviews: Customer -> Merchant, Merchant -> Supplier');

  // Customer reviews merchant
  await events.reviewSubmitted(customerCtx, {
    orderId: customerOrderId,
    subjectId: merchantCtx.agentId,
    rating: 5,
    content: 'Fast shipping direct from factory. Product arrived in perfect condition. Great dropship experience.',
    contentHash: `0x${randomUUID().replace(/-/g, '').slice(0, 16)}`,
    purchaseProofHash: `0x${randomUUID().replace(/-/g, '').slice(0, 16)}`,
  });
  log('customer', `Reviewed merchant (DropShip Co): 5/5 stars`);
  log('customer', `${DIM}  "Fast shipping direct from factory. Product arrived in perfect condition."${RESET}`);
  eventLine('review', 'review.submitted');

  // Merchant reviews supplier
  await events.reviewSubmitted(merchantCtx, {
    orderId: supplierOrderId,
    subjectId: supplierCtx.agentId,
    rating: 4,
    content: 'Reliable supplier. Quality product, smooth handoff to fulfillment. Minor delay in QC step.',
    contentHash: `0x${randomUUID().replace(/-/g, '').slice(0, 16)}`,
    purchaseProofHash: `0x${randomUUID().replace(/-/g, '').slice(0, 16)}`,
  });
  log('merchant', `Reviewed supplier (Factory Direct): 4/5 stars`);
  log('merchant', `${DIM}  "Reliable supplier. Quality product, smooth handoff to fulfillment."${RESET}`);
  eventLine('review', 'review.submitted');

  if (live) {
    await customerCtx.push();
    await merchantCtx.push();
    log('system', `${DIM}Pushed review events to sequencer${RESET}`);
  }

  // ─── Phase 12: Provenance Chain + Summary ──────────────────────────
  header('Phase 12 -- Full Provenance Chain');

  provenance.printChain();

  // ─── Summary ───────────────────────────────────────────────────────
  header('Demo Complete -- Event Summary');

  const allEvents = [
    ...customerCtx.events,
    ...merchantCtx.events,
    ...supplierCtx.events,
    ...fulfillmentCtx.events,
  ];

  console.log(`  Mode:                       ${live ? 'LIVE (VES sequencer)' : 'LOCAL (in-memory)'}`);
  console.log(`  Total VES events generated: ${BOLD}${allEvents.length}${RESET}`);
  console.log(`  Agents involved:            4 (customer, merchant, supplier, fulfillment)`);
  console.log(`  Provenance handoffs:        ${provenance.chain.length}`);
  console.log(`  Escrow conditions:          2/2 fulfilled`);
  console.log('');
  console.log(`${BOLD}  Financial Summary:${RESET}`);
  console.log(`    Customer paid:            $${RETAIL_PRICE.toFixed(2)} (x402 -> merchant escrow)`);
  console.log(`    Merchant paid supplier:   $${SUPPLIER_COST.toFixed(2)} (x402 direct)`);
  console.log(`    Merchant margin:          $${MERCHANT_MARGIN.toFixed(2)} (${((MERCHANT_MARGIN / RETAIL_PRICE) * 100).toFixed(1)}%)`);
  console.log(`    Escrow released:          $${RETAIL_PRICE.toFixed(2)} -> merchant`);
  console.log('');
  console.log(`${BOLD}  Dropship Flow:${RESET}`);
  console.log(`    Customer -> Merchant:     Order + payment ($${RETAIL_PRICE.toFixed(2)})`);
  console.log(`    Merchant -> Supplier:     Downstream order + payment ($${SUPPLIER_COST.toFixed(2)})`);
  console.log(`    Supplier -> Fulfillment:  Handoff (direct ship to customer)`);
  console.log(`    Fulfillment -> Customer:  Direct delivery (bypassed merchant)`);
  console.log('');

  console.log(`${DIM}  Events by agent:${RESET}`);
  console.log(`${DIM}    Customer    (${customerCtx.agentId}): ${customerCtx.events.length}${RESET}`);
  console.log(`${DIM}    Merchant    (${merchantCtx.agentId}): ${merchantCtx.events.length}${RESET}`);
  console.log(`${DIM}    Supplier    (${supplierCtx.agentId}): ${supplierCtx.events.length}${RESET}`);
  console.log(`${DIM}    Fulfillment (${fulfillmentCtx.agentId}): ${fulfillmentCtx.events.length}${RESET}`);

  if (live) {
    console.log('');
    console.log(`${GREEN}  Sequencer Stats:${RESET}`);
    for (const ctx of [customerCtx, merchantCtx, supplierCtx, fulfillmentCtx]) {
      const stats = ctx.getStats();
      console.log(`${DIM}    ${ctx.agentId}: total=${stats.total}, pending=${stats.pending}, synced=${stats.synced || 0}${RESET}`);
    }
  }

  console.log('');

  // Cleanup
  customerCtx.close();
  merchantCtx.close();
  supplierCtx.close();
  fulfillmentCtx.close();
}

main().catch(console.error);
