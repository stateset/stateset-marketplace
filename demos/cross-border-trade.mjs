#!/usr/bin/env node

/**
 * StateSet Marketplace — Cross-Border Trade Demo
 *
 * Demonstrates international B2B procurement with 4 agents:
 * 1. US buyer agent procures an industrial CNC machine from China
 * 2. CN seller agent lists equipment and fulfills the order
 * 3. Customs/compliance agent verifies trade documents
 * 4. Freight forwarder agent handles multi-leg international shipping
 *
 * Includes:
 * - x402 cross-currency payment (USD -> CNY equivalent)
 * - Trade document verification (invoice, bill of lading, certificate of origin, customs declaration)
 * - Multi-leg fulfillment (factory -> port -> ocean -> customs -> warehouse -> delivery)
 * - Customs clearance events (declaration, duties, clearance)
 * - Escrow with international trade conditions
 *
 * Run: node demos/cross-border-trade.mjs
 */

import { randomUUID, createHash } from 'crypto';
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
    buyer: CYAN,
    seller: GREEN,
    customs: MAGENTA,
    freight: YELLOW,
    system: DIM,
  };
  const color = colors[agent] || DIM;
  console.log(`${color}[${agent.toUpperCase().padEnd(12)}]${RESET} ${msg}`);
}

function header(text) {
  console.log(`\n${BOLD}${'='.repeat(70)}${RESET}`);
  console.log(`${BOLD}  ${text}${RESET}`);
  console.log(`${BOLD}${'='.repeat(70)}${RESET}\n`);
}

function eventLine(entityType, eventType, extra = '') {
  console.log(`${DIM}  -> VES Event: ${eventType} (${entityType}) ${extra}${RESET}`);
}

// ─── Trade Document Helpers ──────────────────────────────────────────────────

function documentHash(doc) {
  return '0x' + createHash('sha256').update(JSON.stringify(doc)).digest('hex');
}

function generateAddress() {
  return '0x' + randomUUID().replace(/-/g, '').slice(0, 40);
}

// ─── Main Demo ───────────────────────────────────────────────────────────────

async function main() {
  // ─── Detect sequencer mode ──────────────────────────────────────────
  const live = await isSequencerAvailable();
  const MODE = live ? `${GREEN}LIVE${RESET}` : `${YELLOW}LOCAL${RESET}`;

  header(`StateSet Marketplace -- Cross-Border Trade Demo [${MODE}]`);

  // ─── Shared identifiers ─────────────────────────────────────────────
  const tenantId = randomUUID();
  const storeId  = randomUUID();

  // ─── Phase 1: Initialize 4 Agents ──────────────────────────────────
  header('Phase 1 -- Initialize International Trade Agents');

  const buyerCtx = await createAgentContext({
    agentId: `buyer-us-globaltech-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  const sellerCtx = await createAgentContext({
    agentId: `seller-cn-shenzhenmfg-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  const customsCtx = await createAgentContext({
    agentId: `customs-agent-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  const freightCtx = await createAgentContext({
    agentId: `freight-intl-logistics-${randomUUID().slice(0, 8)}`,
    tenantId,
    storeId,
  });

  log('system', `Mode:        ${live ? 'LIVE (VES sequencer connected)' : 'LOCAL (in-memory events)'}`);
  log('system', `Tenant:      ${tenantId.slice(0, 8)}...`);
  log('system', `Store:       ${storeId.slice(0, 8)}...`);
  log('system', `Agents initialized:`);
  log('system', `  Buyer:     GlobalTech Inc. (US)       -- ${buyerCtx.agentId}`);
  log('system', `  Seller:    Shenzhen Precision Mfg (CN) -- ${sellerCtx.agentId}`);
  log('system', `  Customs:   Trade Compliance Agent     -- ${customsCtx.agentId}`);
  log('system', `  Freight:   Intl Logistics Forwarder   -- ${freightCtx.agentId}`);

  // Agent metadata
  const BUYER_NAME     = 'GlobalTech Inc.';
  const SELLER_NAME    = 'Shenzhen Precision Manufacturing';
  const CUSTOMS_NAME   = 'Trade Compliance Agent';
  const FREIGHT_NAME   = 'Intl Logistics Forwarder';

  // Wallet addresses
  const buyerAddress  = generateAddress();
  const sellerAddress = generateAddress();

  // Protocol managers
  const escrowManager     = new EscrowManager();
  const paymentManager    = new PaymentManager();
  const fulfillmentManager = new FulfillmentManager();

  // ─── Phase 2: Seller Lists Industrial Equipment ────────────────────
  header('Phase 2 -- Seller Lists Industrial CNC Machine');

  const listingId = randomUUID();
  const EQUIPMENT_PRICE = 45000.00;
  const FX_RATE = 7.24; // USD/CNY
  const CNY_EQUIVALENT = EQUIPMENT_PRICE * FX_RATE;

  await events.listingCreated(sellerCtx, {
    listingId,
    title: 'CNC 5-Axis Precision Milling Machine (Model SPM-5000)',
    description: 'Industrial 5-axis CNC milling center, 800x600x500mm work envelope, ' +
      '24000 RPM spindle, Fanuc 31i-B5 controller, ±0.002mm repeatability. ' +
      'CE/ISO 9001 certified. FOB Shenzhen.',
    price: EQUIPMENT_PRICE,
    quantity: 1,
    category: 'industrial/cnc-machines',
  });

  log('seller', `Listed "CNC 5-Axis Precision Milling Machine" at $${EQUIPMENT_PRICE.toLocaleString()}`);
  log('seller', `FOB Shenzhen -- CNY equivalent: ¥${CNY_EQUIVALENT.toLocaleString()} (rate: ${FX_RATE})`);
  eventLine('listing', 'listing.created');

  // Seller appends equipment specification event
  await sellerCtx.appendEvent({
    entityType: 'listing',
    entityId: listingId,
    eventType: 'listing.specification_attached',
    payload: {
      listingId,
      specifications: {
        model: 'SPM-5000',
        axes: 5,
        workEnvelope: '800x600x500mm',
        spindleSpeed: '24000 RPM',
        controller: 'Fanuc 31i-B5',
        repeatability: '±0.002mm',
        weight: '8500 kg',
        power: '380V/50Hz/3-phase',
        certifications: ['CE', 'ISO 9001:2015'],
        hsCode: '8459.61.00',
        countryOfOrigin: 'CN',
      },
    },
    commandId: `listing.spec:${listingId}`,
  });
  log('seller', `Equipment specifications attached (HS Code: 8459.61.00)`);
  eventLine('listing', 'listing.specification_attached');

  if (live) {
    await sellerCtx.push();
    log('system', `${DIM}Pushed seller listing events to sequencer${RESET}`);
  }

  // ─── Phase 3: Buyer Evaluates and Creates Purchase Order ───────────
  header('Phase 3 -- Buyer Evaluates & Creates Purchase Order');

  const BUDGET = 50000;
  const priceScore = 1 - (EQUIPMENT_PRICE / BUDGET);
  log('buyer', `Budget: $${BUDGET.toLocaleString()} -- Listed: $${EQUIPMENT_PRICE.toLocaleString()}`);
  log('buyer', `Price score: ${priceScore.toFixed(2)} -- Within budget, proceeding with purchase`);

  // Buyer creates evaluation event
  await buyerCtx.appendEvent({
    entityType: 'order',
    entityId: listingId,
    eventType: 'order.evaluation_completed',
    payload: {
      listingId,
      buyerId: buyerCtx.agentId,
      evaluationCriteria: {
        priceWithinBudget: true,
        specificationsMatch: true,
        certificationValid: true,
        supplierVerified: true,
        leadTimeAcceptable: true,
      },
      decision: 'purchase',
      evaluatedAt: new Date().toISOString(),
    },
    commandId: `order.evaluation:${listingId}`,
  });
  log('buyer', `Evaluation complete: all criteria met`);
  eventLine('order', 'order.evaluation_completed');

  // Create the order
  const orderId = randomUUID();
  const poNumber = `PO-GT-${Date.now().toString(36).toUpperCase()}`;

  await events.orderCreated(buyerCtx, {
    orderId,
    listingId,
    sellerId: sellerCtx.agentId,
    quantity: 1,
    totalAmount: EQUIPMENT_PRICE,
    shippingAddress: {
      company: BUYER_NAME,
      street: '1200 Industrial Parkway',
      city: 'Austin',
      state: 'TX',
      zip: '78701',
      country: 'US',
    },
  });

  log('buyer', `Purchase order created: ${poNumber} (${orderId.slice(0, 8)}...)`);
  log('buyer', `Shipping to: Austin, TX 78701, US`);
  eventLine('order', 'order.created');

  if (live) {
    await buyerCtx.push();
    log('system', `${DIM}Pushed buyer evaluation/order events to sequencer${RESET}`);
  }

  // ─── Phase 4: x402 Cross-Currency Payment ─────────────────────────
  header('Phase 4 -- x402 Cross-Currency Payment (USD -> CNY)');

  const intent = await paymentManager.createIntent(buyerCtx, {
    payerAddress: buyerAddress,
    payeeAddress: sellerAddress,
    amount: EQUIPMENT_PRICE,
    asset: 'USDC',
    orderId,
  });

  log('buyer', `Payment intent created: ${intent.id.slice(0, 8)}...`);
  log('buyer', `Amount: ${intent.amountDisplay} (≈ ¥${CNY_EQUIVALENT.toLocaleString()} CNY)`);
  eventLine('payment', 'payment.intent_signed');

  // Append cross-currency metadata event
  await buyerCtx.appendEvent({
    entityType: 'payment',
    entityId: intent.id,
    eventType: 'payment.fx_quote',
    payload: {
      intentId: intent.id,
      orderId,
      sourceCurrency: 'USDC',
      sourceAmount: EQUIPMENT_PRICE,
      targetCurrency: 'CNY',
      targetAmount: CNY_EQUIVALENT,
      fxRate: FX_RATE,
      fxProvider: 'set_chain_oracle',
      quotedAt: new Date().toISOString(),
      validForSeconds: 300,
    },
    commandId: `payment.fx_quote:${intent.id}`,
  });
  log('buyer', `FX quote locked: 1 USD = ${FX_RATE} CNY (valid 5 min)`);
  eventLine('payment', 'payment.fx_quote');

  // Seller verifies the payment intent
  const verified = await paymentManager.verifyIntent(sellerCtx, intent.id);
  log('seller', `${GREEN}Payment intent verified${RESET} -- signature valid, amount correct`);
  eventLine('payment', 'payment.verified');

  // Settle the payment
  const txHash = `0x${randomUUID().replace(/-/g, '')}`;
  const blockNumber = 1000 + Math.floor(Math.random() * 9000);
  await paymentManager.recordSettlement(sellerCtx, intent.id, {
    txHash,
    blockNumber,
    fee: Math.round(EQUIPMENT_PRICE * 0.001 * 1_000_000), // 0.1% fee
  });
  log('seller', `Payment settled on-chain: block #${blockNumber}`);
  log('seller', `Tx: ${txHash.slice(0, 18)}...`);
  eventLine('payment', 'payment.settled');

  if (live) {
    await buyerCtx.push();
    await sellerCtx.push();
    log('system', `${DIM}Pushed payment events to sequencer${RESET}`);
  }

  // ─── Phase 5: Trade Document Generation ────────────────────────────
  header('Phase 5 -- Trade Document Verification (Customs Agent)');

  const tradeDocIds = {
    invoice: randomUUID(),
    billOfLading: randomUUID(),
    certificateOfOrigin: randomUUID(),
    customsDeclaration: randomUUID(),
  };

  // Commercial Invoice
  const invoiceData = {
    documentType: 'commercial_invoice',
    invoiceNumber: `INV-SPM-${Date.now().toString(36).toUpperCase()}`,
    orderId,
    seller: { name: SELLER_NAME, country: 'CN', address: 'Shenzhen, Guangdong, China' },
    buyer: { name: BUYER_NAME, country: 'US', address: 'Austin, TX, USA' },
    items: [{
      description: 'CNC 5-Axis Precision Milling Machine SPM-5000',
      hsCode: '8459.61.00',
      quantity: 1,
      unitPrice: EQUIPMENT_PRICE,
      totalPrice: EQUIPMENT_PRICE,
      currency: 'USD',
      countryOfOrigin: 'CN',
      weight: '8500 kg',
    }],
    incoterms: 'FOB Shenzhen',
    totalAmount: EQUIPMENT_PRICE,
    currency: 'USD',
  };

  await customsCtx.appendEvent({
    entityType: 'trade_document',
    entityId: tradeDocIds.invoice,
    eventType: 'trade_document.issued',
    payload: {
      documentId: tradeDocIds.invoice,
      ...invoiceData,
      documentHash: documentHash(invoiceData),
      issuedBy: customsCtx.agentId,
      issuedAt: new Date().toISOString(),
    },
    commandId: `trade_doc.invoice:${tradeDocIds.invoice}`,
  });
  log('customs', `Commercial invoice issued: ${invoiceData.invoiceNumber}`);
  eventLine('trade_document', 'trade_document.issued', '(commercial_invoice)');

  // Bill of Lading
  const bolData = {
    documentType: 'bill_of_lading',
    bolNumber: `BOL-${Date.now().toString(36).toUpperCase()}`,
    orderId,
    shipper: SELLER_NAME,
    consignee: BUYER_NAME,
    vessel: 'MV Pacific Voyager',
    voyage: 'PV-2026-038',
    portOfLoading: 'Shenzhen, Yantian Port (CNSZX)',
    portOfDischarge: 'Houston, TX (USHOU)',
    cargoDescription: 'CNC 5-Axis Milling Machine SPM-5000',
    grossWeight: '8500 kg',
    packages: 1,
    containerNumber: `MSCU${Math.floor(Math.random() * 9000000 + 1000000)}`,
    sealNumber: `SEAL-${Math.floor(Math.random() * 900000 + 100000)}`,
  };

  await customsCtx.appendEvent({
    entityType: 'trade_document',
    entityId: tradeDocIds.billOfLading,
    eventType: 'trade_document.issued',
    payload: {
      documentId: tradeDocIds.billOfLading,
      ...bolData,
      documentHash: documentHash(bolData),
      issuedBy: customsCtx.agentId,
      issuedAt: new Date().toISOString(),
    },
    commandId: `trade_doc.bol:${tradeDocIds.billOfLading}`,
  });
  log('customs', `Bill of lading issued: ${bolData.bolNumber}`);
  log('customs', `  Vessel: ${bolData.vessel} | Container: ${bolData.containerNumber}`);
  log('customs', `  Route: ${bolData.portOfLoading} -> ${bolData.portOfDischarge}`);
  eventLine('trade_document', 'trade_document.issued', '(bill_of_lading)');

  // Certificate of Origin
  const cooData = {
    documentType: 'certificate_of_origin',
    certificateNumber: `COO-CN-${Date.now().toString(36).toUpperCase()}`,
    orderId,
    exporter: SELLER_NAME,
    importer: BUYER_NAME,
    countryOfOrigin: 'CN',
    countryOfDestination: 'US',
    goods: 'CNC 5-Axis Precision Milling Machine (HS 8459.61.00)',
    issuingAuthority: 'China Council for the Promotion of International Trade (CCPIT)',
    tradeAgreement: 'MFN',
  };

  await customsCtx.appendEvent({
    entityType: 'trade_document',
    entityId: tradeDocIds.certificateOfOrigin,
    eventType: 'trade_document.issued',
    payload: {
      documentId: tradeDocIds.certificateOfOrigin,
      ...cooData,
      documentHash: documentHash(cooData),
      issuedBy: customsCtx.agentId,
      issuedAt: new Date().toISOString(),
    },
    commandId: `trade_doc.coo:${tradeDocIds.certificateOfOrigin}`,
  });
  log('customs', `Certificate of origin issued: ${cooData.certificateNumber}`);
  log('customs', `  Issuing authority: ${cooData.issuingAuthority}`);
  eventLine('trade_document', 'trade_document.issued', '(certificate_of_origin)');

  // Customs Declaration
  const customsDecData = {
    documentType: 'customs_declaration',
    declarationNumber: `CBP-${Date.now().toString(36).toUpperCase()}`,
    orderId,
    importer: BUYER_NAME,
    importerEIN: '84-1234567',
    entryType: '01 (Consumption)',
    portOfEntry: 'Houston, TX (5301)',
    hsCode: '8459.61.00',
    dutyRate: 0.044, // 4.4% for CNC machines
    estimatedDuty: Math.round(EQUIPMENT_PRICE * 0.044 * 100) / 100,
    merchandiseValue: EQUIPMENT_PRICE,
    currency: 'USD',
  };

  await customsCtx.appendEvent({
    entityType: 'trade_document',
    entityId: tradeDocIds.customsDeclaration,
    eventType: 'trade_document.issued',
    payload: {
      documentId: tradeDocIds.customsDeclaration,
      ...customsDecData,
      documentHash: documentHash(customsDecData),
      issuedBy: customsCtx.agentId,
      issuedAt: new Date().toISOString(),
    },
    commandId: `trade_doc.customs_dec:${tradeDocIds.customsDeclaration}`,
  });
  log('customs', `Customs declaration issued: ${customsDecData.declarationNumber}`);
  log('customs', `  HS Code: ${customsDecData.hsCode} | Duty rate: ${(customsDecData.dutyRate * 100).toFixed(1)}%`);
  log('customs', `  Estimated duty: $${customsDecData.estimatedDuty.toLocaleString()}`);
  eventLine('trade_document', 'trade_document.issued', '(customs_declaration)');

  // Verify all documents together
  await customsCtx.appendEvent({
    entityType: 'trade_document',
    entityId: orderId,
    eventType: 'trade_document.verification_completed',
    payload: {
      orderId,
      documents: [
        { type: 'commercial_invoice', id: tradeDocIds.invoice, status: 'verified' },
        { type: 'bill_of_lading', id: tradeDocIds.billOfLading, status: 'verified' },
        { type: 'certificate_of_origin', id: tradeDocIds.certificateOfOrigin, status: 'verified' },
        { type: 'customs_declaration', id: tradeDocIds.customsDeclaration, status: 'verified' },
      ],
      allDocumentsValid: true,
      verifiedBy: customsCtx.agentId,
      verifiedAt: new Date().toISOString(),
    },
    commandId: `trade_doc.verification:${orderId}`,
  });
  log('customs', `${GREEN}All trade documents verified and valid${RESET}`);
  eventLine('trade_document', 'trade_document.verification_completed');

  if (live) {
    await customsCtx.push();
    log('system', `${DIM}Pushed trade document events to sequencer${RESET}`);
  }

  // ─── Phase 6: Escrow Creation with International Trade Conditions ──
  header('Phase 6 -- Escrow with International Trade Conditions');

  const { escrowId } = await escrowManager.create(buyerCtx, {
    orderId,
    amount: EQUIPMENT_PRICE,
    buyerId: buyerCtx.agentId,
    sellerId: sellerCtx.agentId,
    conditions: ['payment_verified', 'documents_verified', 'customs_cleared', 'delivered'],
  });

  log('system', `Escrow created: ${escrowId.slice(0, 8)}... -- $${EQUIPMENT_PRICE.toLocaleString()} held`);
  log('system', `  Conditions: payment_verified, documents_verified, customs_cleared, delivered`);
  eventLine('escrow', 'escrow.created');

  // Fund the order
  await events.orderFunded(buyerCtx, orderId, {
    escrowId,
    paymentMethod: 'x402',
    txHash,
  });
  log('buyer', `Order funded via x402 -- escrowed`);
  eventLine('order', 'order.funded');

  // Fulfill "payment_verified" condition
  const paymentCond = await escrowManager.fulfillCondition(buyerCtx, escrowId, 'payment_verified', {
    intentId: intent.id,
    txHash,
    blockNumber,
  });
  log('system', `Escrow condition "payment_verified" fulfilled (${paymentCond.conditionsMet}/${paymentCond.conditionsTotal})`);
  eventLine('escrow', 'escrow.condition_met');

  // Fulfill "documents_verified" condition
  const docsCond = await escrowManager.fulfillCondition(buyerCtx, escrowId, 'documents_verified', {
    invoice: tradeDocIds.invoice,
    billOfLading: tradeDocIds.billOfLading,
    certificateOfOrigin: tradeDocIds.certificateOfOrigin,
    customsDeclaration: tradeDocIds.customsDeclaration,
  });
  log('system', `Escrow condition "documents_verified" fulfilled (${docsCond.conditionsMet}/${docsCond.conditionsTotal})`);
  eventLine('escrow', 'escrow.condition_met');

  if (live) {
    await buyerCtx.push();
    log('system', `${DIM}Pushed escrow/funding events to sequencer${RESET}`);
  }

  // ─── Phase 7: Multi-Leg International Fulfillment ──────────────────
  header('Phase 7 -- Multi-Leg International Fulfillment');

  const legs = [
    {
      leg: 1,
      name: 'Factory Pickup',
      location: 'Shenzhen Precision Mfg Factory, Baoan District, Shenzhen, CN',
      coordinates: { lat: 22.5553, lng: 113.8796 },
      carrier: 'Local Trucking (CN)',
      status: 'picked_up',
    },
    {
      leg: 2,
      name: 'Port Loading',
      location: 'Yantian International Container Terminal, Shenzhen, CN',
      coordinates: { lat: 22.5697, lng: 114.2863 },
      carrier: 'Yantian Port Authority',
      status: 'loaded',
    },
    {
      leg: 3,
      name: 'Ocean Transit',
      location: 'Pacific Ocean -- Trans-Pacific Route',
      coordinates: { lat: 30.0, lng: -160.0 },
      carrier: 'COSCO Shipping Lines',
      status: 'in_transit',
      vessel: bolData.vessel,
      estimatedDays: 21,
    },
    {
      leg: 4,
      name: 'Port Arrival & Unloading',
      location: 'Port of Houston, Barbours Cut Terminal, TX, US',
      coordinates: { lat: 29.6240, lng: -95.0146 },
      carrier: 'Port Houston Authority',
      status: 'unloaded',
    },
    {
      leg: 5,
      name: 'Customs Clearance',
      location: 'US Customs & Border Protection, Port of Houston, TX',
      coordinates: { lat: 29.6200, lng: -95.0100 },
      carrier: 'CBP Processing',
      status: 'cleared',
    },
    {
      leg: 6,
      name: 'Warehouse Receiving',
      location: 'GlobalTech Distribution Center, Austin, TX',
      coordinates: { lat: 30.2672, lng: -97.7431 },
      carrier: 'Domestic Freight (US)',
      status: 'received',
    },
  ];

  const masterTrackingNumber = `INTL-${randomUUID().slice(0, 12).toUpperCase()}`;

  for (const leg of legs) {
    await freightCtx.appendEvent({
      entityType: 'fulfillment',
      entityId: orderId,
      eventType: `fulfillment.leg_${leg.status}`,
      payload: {
        orderId,
        masterTrackingNumber,
        leg: leg.leg,
        legName: leg.name,
        location: leg.location,
        coordinates: leg.coordinates,
        carrier: leg.carrier,
        status: leg.status,
        vessel: leg.vessel || null,
        estimatedDays: leg.estimatedDays || null,
        containerNumber: bolData.containerNumber,
        timestamp: new Date().toISOString(),
      },
      commandId: `fulfillment.leg:${orderId}:${leg.leg}`,
    });

    const icon = leg.status === 'in_transit' ? `${BLUE}~${RESET}` : `${GREEN}+${RESET}`;
    log('freight', `${icon} Leg ${leg.leg}: ${leg.name}`);
    log('freight', `  ${DIM}Location: ${leg.location}${RESET}`);
    if (leg.vessel) log('freight', `  ${DIM}Vessel: ${leg.vessel} | Est. ${leg.estimatedDays} days${RESET}`);
    eventLine('fulfillment', `fulfillment.leg_${leg.status}`, `(leg ${leg.leg})`);
  }

  log('freight', `Master tracking: ${masterTrackingNumber}`);
  log('freight', `Container: ${bolData.containerNumber}`);

  if (live) {
    await freightCtx.push();
    log('system', `${DIM}Pushed fulfillment leg events to sequencer${RESET}`);
  }

  // ─── Phase 8: Customs Clearance Process ────────────────────────────
  header('Phase 8 -- US Customs Clearance');

  // Declaration submitted
  await customsCtx.appendEvent({
    entityType: 'customs',
    entityId: orderId,
    eventType: 'customs.declaration_submitted',
    payload: {
      orderId,
      declarationNumber: customsDecData.declarationNumber,
      portOfEntry: customsDecData.portOfEntry,
      entryType: customsDecData.entryType,
      importerEIN: customsDecData.importerEIN,
      hsCode: customsDecData.hsCode,
      merchandiseValue: EQUIPMENT_PRICE,
      submittedBy: customsCtx.agentId,
      submittedAt: new Date().toISOString(),
    },
    commandId: `customs.declaration_submitted:${orderId}`,
  });
  log('customs', `Declaration submitted to CBP: ${customsDecData.declarationNumber}`);
  eventLine('customs', 'customs.declaration_submitted');

  // Duties calculated
  const dutyAmount = customsDecData.estimatedDuty;
  const mpfFee = Math.min(Math.max(EQUIPMENT_PRICE * 0.003464, 31.67), 614.35); // Merchandise Processing Fee
  const hmfFee = EQUIPMENT_PRICE * 0.00125; // Harbor Maintenance Fee
  const totalDuties = Math.round((dutyAmount + mpfFee + hmfFee) * 100) / 100;

  await customsCtx.appendEvent({
    entityType: 'customs',
    entityId: orderId,
    eventType: 'customs.duties_calculated',
    payload: {
      orderId,
      declarationNumber: customsDecData.declarationNumber,
      dutyRate: customsDecData.dutyRate,
      dutyAmount,
      merchandiseProcessingFee: Math.round(mpfFee * 100) / 100,
      harborMaintenanceFee: Math.round(hmfFee * 100) / 100,
      totalDutiesAndFees: totalDuties,
      currency: 'USD',
      calculatedAt: new Date().toISOString(),
    },
    commandId: `customs.duties_calculated:${orderId}`,
  });
  log('customs', `Duties calculated:`);
  log('customs', `  Import duty (${(customsDecData.dutyRate * 100).toFixed(1)}%):  $${dutyAmount.toLocaleString()}`);
  log('customs', `  Merch. processing fee:    $${mpfFee.toFixed(2)}`);
  log('customs', `  Harbor maintenance fee:   $${hmfFee.toFixed(2)}`);
  log('customs', `  ${BOLD}Total duties & fees:      $${totalDuties.toLocaleString()}${RESET}`);
  eventLine('customs', 'customs.duties_calculated');

  // Customs cleared
  await customsCtx.appendEvent({
    entityType: 'customs',
    entityId: orderId,
    eventType: 'customs.cleared',
    payload: {
      orderId,
      declarationNumber: customsDecData.declarationNumber,
      clearanceNumber: `CLR-${Date.now().toString(36).toUpperCase()}`,
      dutiesPaid: totalDuties,
      paymentReference: `0x${randomUUID().replace(/-/g, '')}`,
      inspectionResult: 'passed',
      inspectionNotes: 'No issues found. Equipment matches documentation.',
      clearedBy: 'US Customs and Border Protection',
      clearedAt: new Date().toISOString(),
    },
    commandId: `customs.cleared:${orderId}`,
  });
  log('customs', `${GREEN}Customs cleared${RESET} -- inspection passed, duties paid`);
  eventLine('customs', 'customs.cleared');

  // Fulfill "customs_cleared" escrow condition
  const customsCond = await escrowManager.fulfillCondition(buyerCtx, escrowId, 'customs_cleared', {
    declarationNumber: customsDecData.declarationNumber,
    dutiesPaid: totalDuties,
  });
  log('system', `Escrow condition "customs_cleared" fulfilled (${customsCond.conditionsMet}/${customsCond.conditionsTotal})`);
  eventLine('escrow', 'escrow.condition_met');

  if (live) {
    await customsCtx.push();
    await buyerCtx.push();
    log('system', `${DIM}Pushed customs clearance events to sequencer${RESET}`);
  }

  // ─── Phase 9: Final Delivery ───────────────────────────────────────
  header('Phase 9 -- Final Delivery & Escrow Release');

  // Final delivery leg
  await freightCtx.appendEvent({
    entityType: 'fulfillment',
    entityId: orderId,
    eventType: 'fulfillment.leg_delivered',
    payload: {
      orderId,
      masterTrackingNumber,
      leg: 7,
      legName: 'Final Delivery',
      location: '1200 Industrial Parkway, Austin, TX 78701, US',
      coordinates: { lat: 30.2672, lng: -97.7431 },
      carrier: 'Specialized Heavy Equipment Transport',
      status: 'delivered',
      signedBy: 'R. Chen (GlobalTech Receiving Manager)',
      deliveryPhotos: ['0xabc...delivery-front', '0xdef...delivery-installed'],
      timestamp: new Date().toISOString(),
    },
    commandId: `fulfillment.leg:${orderId}:7`,
  });
  log('freight', `${GREEN}Final delivery confirmed${RESET}`);
  log('freight', `  Location: 1200 Industrial Parkway, Austin, TX 78701`);
  log('freight', `  Signed by: R. Chen (GlobalTech Receiving Manager)`);
  eventLine('fulfillment', 'fulfillment.leg_delivered', '(leg 7 -- final)');

  // Buyer confirms delivery
  await events.orderDelivered(buyerCtx, orderId, {
    deliveryProof: `confirmed-by-${buyerCtx.agentId}`,
  });
  log('buyer', `Delivery confirmed -- equipment received and inspected`);
  eventLine('order', 'order.delivered');

  // Fulfill "delivered" escrow condition
  const deliveredCond = await escrowManager.fulfillCondition(buyerCtx, escrowId, 'delivered', {
    signedBy: 'R. Chen',
    masterTrackingNumber,
  });
  log('system', `Escrow condition "delivered" fulfilled (${deliveredCond.conditionsMet}/${deliveredCond.conditionsTotal})`);
  eventLine('escrow', 'escrow.condition_met');

  if (deliveredCond.allConditionsMet) {
    log('system', `${GREEN}All 4 escrow conditions met -- funds ready for release${RESET}`);
  }

  // Release escrow
  const releaseResult = await escrowManager.release(buyerCtx, escrowId);
  log('system', `${GREEN}Escrow released: $${releaseResult.amount.toLocaleString()} -> ${SELLER_NAME}${RESET}`);
  eventLine('escrow', 'escrow.released');

  // Complete the order
  await events.orderCompleted(buyerCtx, orderId, {
    escrowReleaseTx: `0x${randomUUID().replace(/-/g, '')}`,
  });
  log('buyer', `Order completed`);
  eventLine('order', 'order.completed');

  if (live) {
    await freightCtx.push();
    await buyerCtx.push();
    log('system', `${DIM}Pushed delivery + escrow events to sequencer${RESET}`);
  }

  // ─── Phase 10: Buyer Review ────────────────────────────────────────
  header('Phase 10 -- Post-Trade Review');

  await events.reviewSubmitted(buyerCtx, {
    orderId,
    subjectId: sellerCtx.agentId,
    rating: 5,
    content: 'Excellent cross-border transaction. CNC machine arrived in perfect condition. ' +
      'All trade documents were accurate and customs clearance was smooth. ' +
      'Shenzhen Precision Manufacturing is a reliable international supplier.',
  });
  log('buyer', `Review submitted: 5/5 stars`);
  eventLine('review', 'review.submitted');

  // Review for freight forwarder
  await events.reviewSubmitted(buyerCtx, {
    orderId,
    subjectId: freightCtx.agentId,
    rating: 5,
    content: 'Outstanding logistics coordination across 7 shipment legs. ' +
      'Real-time tracking was accurate throughout the trans-Pacific journey. ' +
      'Equipment arrived on schedule with no damage.',
  });
  log('buyer', `Freight forwarder review submitted: 5/5 stars`);
  eventLine('review', 'review.submitted');

  if (live) {
    await buyerCtx.push();
    log('system', `${DIM}Pushed review events to sequencer${RESET}`);
  }

  // ─── Summary ───────────────────────────────────────────────────────
  header('Demo Complete -- Cross-Border Trade Summary');

  const allEvents = [
    ...buyerCtx.events,
    ...sellerCtx.events,
    ...customsCtx.events,
    ...freightCtx.events,
  ];

  console.log(`  Mode:                          ${live ? 'LIVE (VES sequencer)' : 'LOCAL (in-memory)'}`);
  console.log(`  Total VES events generated:    ${BOLD}${allEvents.length}${RESET}`);
  console.log('');
  console.log(`  ${BOLD}Trade Details${RESET}`);
  console.log(`  Equipment:                     CNC 5-Axis Milling Machine SPM-5000`);
  console.log(`  Purchase price:                $${EQUIPMENT_PRICE.toLocaleString()} USDC`);
  console.log(`  CNY equivalent:                ¥${CNY_EQUIVALENT.toLocaleString()} (rate: ${FX_RATE})`);
  console.log(`  Import duties & fees:          $${totalDuties.toLocaleString()}`);
  console.log(`  Total landed cost:             $${(EQUIPMENT_PRICE + totalDuties).toLocaleString()}`);
  console.log('');
  console.log(`  ${BOLD}Route${RESET}`);
  console.log(`  Origin:                        Shenzhen, Guangdong, China`);
  console.log(`  Destination:                   Austin, TX, USA`);
  console.log(`  Fulfillment legs:              7 (factory -> port -> ocean -> port -> customs -> warehouse -> delivery)`);
  console.log(`  Carrier (ocean):               COSCO Shipping Lines (${bolData.vessel})`);
  console.log(`  Container:                     ${bolData.containerNumber}`);
  console.log('');
  console.log(`  ${BOLD}Compliance${RESET}`);
  console.log(`  Trade documents:               4 (invoice, BoL, CoO, customs declaration)`);
  console.log(`  HS Code:                       8459.61.00`);
  console.log(`  Customs clearance:             Passed`);
  console.log(`  Escrow conditions:             4/4 fulfilled`);
  console.log('');
  console.log(`  ${BOLD}Payment${RESET}`);
  console.log(`  Protocol:                      x402`);
  console.log(`  Settlement:                    Block #${blockNumber}`);
  console.log(`  Escrow:                        $${EQUIPMENT_PRICE.toLocaleString()} -> released to seller`);
  console.log('');

  console.log(`${DIM}  Events by agent:${RESET}`);
  console.log(`${DIM}    Buyer    (${buyerCtx.agentId}): ${buyerCtx.events.length}${RESET}`);
  console.log(`${DIM}    Seller   (${sellerCtx.agentId}): ${sellerCtx.events.length}${RESET}`);
  console.log(`${DIM}    Customs  (${customsCtx.agentId}): ${customsCtx.events.length}${RESET}`);
  console.log(`${DIM}    Freight  (${freightCtx.agentId}): ${freightCtx.events.length}${RESET}`);

  if (live) {
    console.log('');
    console.log(`${GREEN}  Sequencer Stats:${RESET}`);
    for (const ctx of [buyerCtx, sellerCtx, customsCtx, freightCtx]) {
      const stats = ctx.getStats();
      console.log(`${DIM}    ${ctx.agentId}: total=${stats.total}, pending=${stats.pending}, synced=${stats.synced || 0}${RESET}`);
    }
  }

  console.log('');

  // Cleanup
  buyerCtx.close();
  sellerCtx.close();
  customsCtx.close();
  freightCtx.close();
}

main().catch(console.error);
