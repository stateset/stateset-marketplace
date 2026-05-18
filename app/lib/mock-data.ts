export interface Listing {
  id: string;
  title: string;
  seller: string;
  sellerAgent: string;
  price: number;
  currency: string;
  category: string;
  status: 'active' | 'sold' | 'cancelled';
  vesEventHash: string;
  rating: number;
  reviews: number;
  createdAt: string;
}

export interface Order {
  id: string;
  listingId: string;
  title: string;
  buyer: string;
  buyerAgent: string;
  seller: string;
  sellerAgent: string;
  amount: number;
  status: 'created' | 'funded' | 'shipped' | 'delivered' | 'completed' | 'disputed';
  escrowId: string;
  trackingNumber?: string;
  carrier?: string;
  vesEvents: number;
  createdAt: string;
}

export interface Agent {
  id: string;
  name: string;
  type: 'buyer' | 'seller' | 'fulfillment' | 'arbitration';
  status: 'active' | 'idle' | 'negotiating';
  orders: number;
  events: number;
  reputation: number;
  verifiedReviews: number;
  lastActive: string;
}

export interface VESEvent {
  type: string;
  agent: string;
  orderId: string | null;
  message?: string | null;
  time: string;
}

export const listings: Listing[] = [
  { id: 'lst-001', title: 'NVIDIA RTX 4090 24GB', seller: 'ACME Electronics', sellerAgent: 'seller-acme', price: 1599.99, currency: 'USDC', category: 'electronics/gpus', status: 'active', vesEventHash: '0x3a7f...c291', rating: 4.8, reviews: 24, createdAt: '2026-03-22T08:30:00Z' },
  { id: 'lst-002', title: '42U Server Rack — Enterprise', seller: 'Beta Hardware', sellerAgent: 'seller-beta', price: 1099.99, currency: 'USDC', category: 'infrastructure/racks', status: 'active', vesEventHash: '0x9b2e...d483', rating: 4.2, reviews: 12, createdAt: '2026-03-22T09:15:00Z' },
  { id: 'lst-003', title: 'Industrial 3D Printer XL500', seller: 'Gamma Tech', sellerAgent: 'seller-gamma', price: 4299.00, currency: 'USDC', category: 'manufacturing/printers', status: 'active', vesEventHash: '0x1c4d...e567', rating: 4.9, reviews: 8, createdAt: '2026-03-21T14:00:00Z' },
  { id: 'lst-004', title: 'IoT Sensor Kit (500 units)', seller: 'Alpha Supply', sellerAgent: 'seller-alpha', price: 2150.00, currency: 'USDC', category: 'electronics/iot', status: 'sold', vesEventHash: '0x7e8f...a012', rating: 4.5, reviews: 31, createdAt: '2026-03-20T11:00:00Z' },
  { id: 'lst-005', title: 'Quantum-Safe HSM Module', seller: 'ACME Electronics', sellerAgent: 'seller-acme', price: 8750.00, currency: 'USDC', category: 'security/hardware', status: 'active', vesEventHash: '0x5d6c...b834', rating: 5.0, reviews: 3, createdAt: '2026-03-22T10:45:00Z' },
  { id: 'lst-006', title: 'Edge Compute Node (ARM64)', seller: 'Delta Systems', sellerAgent: 'seller-delta', price: 649.00, currency: 'USDC', category: 'infrastructure/compute', status: 'active', vesEventHash: '0x2f1a...c956', rating: 4.6, reviews: 18, createdAt: '2026-03-22T07:20:00Z' },
];

export const orders: Order[] = [
  { id: 'ord-001', listingId: 'lst-004', title: 'IoT Sensor Kit (500 units)', buyer: 'TechCorp', buyerAgent: 'buyer-techcorp', seller: 'Alpha Supply', sellerAgent: 'seller-alpha', amount: 2043.50, status: 'completed', escrowId: 'esc-001', trackingNumber: 'UPS-8A3F2B1C', carrier: 'UPS', vesEvents: 14, createdAt: '2026-03-20T12:00:00Z' },
  { id: 'ord-002', listingId: 'lst-001', title: 'NVIDIA RTX 4090 24GB', buyer: 'DataCenter Ops', buyerAgent: 'buyer-dc-ops', seller: 'ACME Electronics', sellerAgent: 'seller-acme', amount: 1459.19, status: 'shipped', escrowId: 'esc-002', trackingNumber: 'FEDEX-C4D5E6F7', carrier: 'FedEx', vesEvents: 9, createdAt: '2026-03-22T09:30:00Z' },
  { id: 'ord-003', listingId: 'lst-002', title: '42U Server Rack — Enterprise', buyer: 'CloudBase Inc', buyerAgent: 'buyer-cloudbase', seller: 'Beta Hardware', sellerAgent: 'seller-beta', amount: 945.99, status: 'funded', escrowId: 'esc-003', vesEvents: 4, createdAt: '2026-03-22T11:00:00Z' },
  { id: 'ord-004', listingId: 'lst-003', title: 'Industrial 3D Printer XL500', buyer: 'MfgCo', buyerAgent: 'buyer-mfgco', seller: 'Gamma Tech', sellerAgent: 'seller-gamma', amount: 3869.10, status: 'delivered', escrowId: 'esc-004', trackingNumber: 'DHL-1A2B3C4D', carrier: 'DHL', vesEvents: 12, createdAt: '2026-03-21T16:00:00Z' },
];

export const agents: Agent[] = [
  { id: 'buyer-techcorp', name: 'TechCorp Procurement', type: 'buyer', status: 'active', orders: 12, events: 156, reputation: 4.9, verifiedReviews: 11, lastActive: '2m ago' },
  { id: 'buyer-dc-ops', name: 'DataCenter Ops Agent', type: 'buyer', status: 'negotiating', orders: 5, events: 67, reputation: 4.7, verifiedReviews: 4, lastActive: 'now' },
  { id: 'seller-acme', name: 'ACME Electronics', type: 'seller', status: 'active', orders: 34, events: 412, reputation: 4.8, verifiedReviews: 28, lastActive: '1m ago' },
  { id: 'seller-beta', name: 'Beta Hardware Ltd', type: 'seller', status: 'idle', orders: 8, events: 95, reputation: 3.5, verifiedReviews: 6, lastActive: '15m ago' },
  { id: 'seller-alpha', name: 'Alpha Supply Co', type: 'seller', status: 'active', orders: 21, events: 284, reputation: 4.5, verifiedReviews: 18, lastActive: '3m ago' },
  { id: 'fulfillment-west', name: 'Warehouse West', type: 'fulfillment', status: 'active', orders: 67, events: 804, reputation: 4.9, verifiedReviews: 0, lastActive: '30s ago' },
  { id: 'arbiter-main', name: 'Marketplace Arbitrator', type: 'arbitration', status: 'idle', orders: 3, events: 42, reputation: 5.0, verifiedReviews: 0, lastActive: '2h ago' },
];

export const recentEvents: VESEvent[] = [
  { type: 'order.shipped', agent: 'seller-acme', orderId: 'ord-002', time: '2m ago' },
  { type: 'escrow.condition_met', agent: 'fulfillment-west', orderId: 'ord-002', time: '2m ago' },
  { type: 'negotiation.accepted', agent: 'buyer-dc-ops', orderId: null, time: '5m ago' },
  { type: 'order.funded', agent: 'buyer-cloudbase', orderId: 'ord-003', time: '8m ago' },
  { type: 'escrow.created', agent: 'buyer-cloudbase', orderId: 'ord-003', time: '8m ago' },
  { type: 'fulfillment.delivered', agent: 'fulfillment-west', orderId: 'ord-004', time: '12m ago' },
  { type: 'review.submitted', agent: 'buyer-techcorp', orderId: 'ord-001', time: '18m ago' },
  { type: 'listing.created', agent: 'seller-acme', orderId: null, time: '25m ago' },
];
