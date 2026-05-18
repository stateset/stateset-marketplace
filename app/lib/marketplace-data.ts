export type ProductCondition = 'new' | 'renewed' | 'open-box';

export interface MarketplaceCategory {
  slug: string;
  name: string;
  description: string;
}

export interface MarketplaceProduct {
  id: string;
  slug: string;
  sku: string;
  title: string;
  shortTitle: string;
  description: string;
  category: string;
  categoryName: string;
  seller: string;
  sellerAgent: string;
  price: number;
  listPrice?: number;
  currency: string;
  rating: number;
  reviews: number;
  stock: number;
  condition: ProductCondition;
  imageUrl: string;
  imageAlt: string;
  badges: string[];
  delivery: string;
  returnWindow: string;
  fulfillment: string;
  bullets: string[];
  specs: Record<string, string>;
}

export const categories: MarketplaceCategory[] = [
  {
    slug: 'compute',
    name: 'Compute',
    description: 'GPUs, edge nodes, servers, and acceleration hardware',
  },
  {
    slug: 'infrastructure',
    name: 'Infrastructure',
    description: 'Racks, networking, power, and warehouse-ready systems',
  },
  {
    slug: 'manufacturing',
    name: 'Manufacturing',
    description: 'Printers, robotics, sensor kits, and production equipment',
  },
  {
    slug: 'security',
    name: 'Security',
    description: 'Hardware security, identity, provenance, and compliance gear',
  },
  {
    slug: 'supply-chain',
    name: 'Supply Chain',
    description: 'Fulfillment, tracking, cold-chain, and inventory systems',
  },
];

export const seedProducts: MarketplaceProduct[] = [
  {
    id: 'gpu-rtx-4090',
    slug: 'nvidia-rtx-4090-24gb',
    sku: 'SS-GPU-4090-24G',
    title: 'NVIDIA RTX 4090 24GB Workstation GPU',
    shortTitle: 'RTX 4090 24GB GPU',
    description:
      'High-throughput GPU for AI inference, rendering, simulation, and workstation acceleration.',
    category: 'compute',
    categoryName: 'Compute',
    seller: 'ACME Electronics',
    sellerAgent: 'seller-acme',
    price: 1599.99,
    listPrice: 1799.99,
    currency: 'USD',
    rating: 4.8,
    reviews: 248,
    stock: 36,
    condition: 'new',
    imageUrl:
      'https://images.unsplash.com/photo-1591488320449-011701bb6704?auto=format&fit=crop&w=900&q=80',
    imageAlt: 'Graphics card with cooling fans installed in a workstation',
    badges: ['Agent verified', 'Fast ship'],
    delivery: 'Arrives May 16-18',
    returnWindow: '30-day returns',
    fulfillment: 'StateSet Fulfillment West',
    bullets: [
      '24GB GDDR6X memory for model inference and rendering workloads',
      'Seller inventory is synchronized through iCommerce stock controls',
      'Escrow-ready checkout can be routed to StateSet marketplace contracts',
    ],
    specs: {
      Memory: '24GB GDDR6X',
      Interface: 'PCIe 4.0',
      Warranty: '3 years',
      Weight: '4.8 lb',
    },
  },
  {
    id: 'edge-arm64-node',
    slug: 'edge-compute-node-arm64',
    sku: 'SS-EDGE-ARM64-16',
    title: 'Edge Compute Node ARM64 with 16-Core SoC',
    shortTitle: 'ARM64 Edge Node',
    description:
      'Compact edge server for warehouse automation, local inference, and distributed commerce workloads.',
    category: 'compute',
    categoryName: 'Compute',
    seller: 'Delta Systems',
    sellerAgent: 'seller-delta',
    price: 649,
    listPrice: 749,
    currency: 'USD',
    rating: 4.6,
    reviews: 118,
    stock: 72,
    condition: 'new',
    imageUrl:
      'https://images.unsplash.com/photo-1518432031352-d6fc5c10da5a?auto=format&fit=crop&w=900&q=80',
    imageAlt: 'Compact circuit board and edge computing hardware',
    badges: ['Bulk pricing', 'Low power'],
    delivery: 'Arrives May 15-17',
    returnWindow: '30-day returns',
    fulfillment: 'StateSet Fulfillment West',
    bullets: [
      'Runs local fulfillment, scanner, and procurement agents',
      'Industrial temperature envelope for floor and warehouse installs',
      'Ships with secure boot and remote attestation support',
    ],
    specs: {
      CPU: '16-core ARM64',
      Memory: '32GB LPDDR5',
      Storage: '1TB NVMe',
      Power: '45W typical',
    },
  },
  {
    id: 'server-rack-42u',
    slug: '42u-enterprise-server-rack',
    sku: 'SS-RACK-42U-ENT',
    title: '42U Enterprise Server Rack with Cable Management',
    shortTitle: '42U Server Rack',
    description:
      'Datacenter rack with lockable doors, cable channels, casters, and load-rated frame.',
    category: 'infrastructure',
    categoryName: 'Infrastructure',
    seller: 'Beta Hardware Ltd',
    sellerAgent: 'seller-beta',
    price: 1099.99,
    listPrice: 1299,
    currency: 'USD',
    rating: 4.3,
    reviews: 86,
    stock: 14,
    condition: 'new',
    imageUrl:
      'https://images.unsplash.com/photo-1558494949-ef010cbdcc31?auto=format&fit=crop&w=900&q=80',
    imageAlt: 'Server racks in a datacenter aisle',
    badges: ['Freight included', 'B2B favorite'],
    delivery: 'Arrives May 20-24',
    returnWindow: '15-day freight returns',
    fulfillment: 'Freight partner verified',
    bullets: [
      'Ships palletized with provenance checkpoints',
      'Designed for standard 19-inch rackmount equipment',
      'Agent-negotiated freight options available at checkout',
    ],
    specs: {
      Height: '42U',
      Depth: '1200mm',
      Load: '3000 lb static',
      Doors: 'Perforated locking',
    },
  },
  {
    id: 'industrial-3d-printer',
    slug: 'industrial-3d-printer-xl500',
    sku: 'SS-MFG-XL500',
    title: 'Industrial 3D Printer XL500',
    shortTitle: 'Industrial 3D Printer',
    description:
      'Large-format additive manufacturing system for fixtures, tooling, and low-volume production.',
    category: 'manufacturing',
    categoryName: 'Manufacturing',
    seller: 'Gamma Tech',
    sellerAgent: 'seller-gamma',
    price: 4299,
    listPrice: 4899,
    currency: 'USD',
    rating: 4.9,
    reviews: 64,
    stock: 9,
    condition: 'new',
    imageUrl:
      'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?auto=format&fit=crop&w=900&q=80',
    imageAlt: 'Manufacturing workstation with industrial equipment',
    badges: ['Installation available', 'Verified reviews'],
    delivery: 'Arrives May 22-27',
    returnWindow: 'Service-backed returns',
    fulfillment: 'Gamma field service',
    bullets: [
      '500mm build volume for jigs, fixtures, and prototypes',
      'Includes onboarding workflow for operator training',
      'Purchase events can be anchored as VES provenance records',
    ],
    specs: {
      'Build Volume': '500 x 500 x 500mm',
      Materials: 'PLA, PETG, nylon, carbon blend',
      Nozzles: 'Dual independent',
      Warranty: '2 years',
    },
  },
  {
    id: 'iot-sensor-kit',
    slug: 'iot-sensor-kit-500-units',
    sku: 'SS-IOT-SENS-500',
    title: 'IoT Sensor Kit for Warehouse Monitoring, 500 Units',
    shortTitle: 'IoT Sensor Kit',
    description:
      'Bulk sensor kit for temperature, movement, and asset telemetry across warehouses and freight lanes.',
    category: 'supply-chain',
    categoryName: 'Supply Chain',
    seller: 'Alpha Supply Co',
    sellerAgent: 'seller-alpha',
    price: 2150,
    listPrice: 2399,
    currency: 'USD',
    rating: 4.5,
    reviews: 311,
    stock: 24,
    condition: 'new',
    imageUrl:
      'https://images.unsplash.com/photo-1518770660439-4636190af475?auto=format&fit=crop&w=900&q=80',
    imageAlt: 'Electronic sensors and circuit board components',
    badges: ['Volume discount', 'Provenance ready'],
    delivery: 'Arrives May 17-19',
    returnWindow: '30-day returns',
    fulfillment: 'StateSet Fulfillment Central',
    bullets: [
      '500 serialized sensors for location and condition monitoring',
      'Designed for custody transfer and checkpoint event capture',
      'Bulk order workflow supports split shipments',
    ],
    specs: {
      Quantity: '500 units',
      Battery: '24 months typical',
      Connectivity: 'BLE and LoRaWAN',
      Sensors: 'Temperature, motion, humidity',
    },
  },
  {
    id: 'hsm-module',
    slug: 'quantum-safe-hsm-module',
    sku: 'SS-HSM-QS-1',
    title: 'Quantum-Safe HSM Module',
    shortTitle: 'Quantum-Safe HSM',
    description:
      'Hardware security module for signing, key custody, and policy-controlled settlement workflows.',
    category: 'security',
    categoryName: 'Security',
    seller: 'ACME Electronics',
    sellerAgent: 'seller-acme',
    price: 8750,
    listPrice: 9400,
    currency: 'USD',
    rating: 5,
    reviews: 19,
    stock: 5,
    condition: 'new',
    imageUrl:
      'https://images.unsplash.com/photo-1550751827-4bd374c3f58b?auto=format&fit=crop&w=900&q=80',
    imageAlt: 'Secure computing hardware and circuit traces',
    badges: ['Limited stock', 'Compliance ready'],
    delivery: 'Arrives May 21-23',
    returnWindow: 'Special order terms',
    fulfillment: 'Secure courier',
    bullets: [
      'Supports policy-driven key custody for commerce workflows',
      'Designed for high-assurance payment and event signing operations',
      'Secure courier fulfillment with chain-of-custody checkpoints',
    ],
    specs: {
      Algorithms: 'Hybrid and strict signing modes',
      Form: 'PCIe module',
      Compliance: 'FIPS-oriented controls',
      Warranty: '3 years',
    },
  },
  {
    id: 'autonomous-scanner',
    slug: 'warehouse-autonomous-scanner',
    sku: 'SS-WH-SCAN-A1',
    title: 'Warehouse Autonomous Scanner Kit',
    shortTitle: 'Autonomous Scanner Kit',
    description:
      'Mobile scanning bundle for cycle counts, pick validation, and VES checkpoint capture.',
    category: 'supply-chain',
    categoryName: 'Supply Chain',
    seller: 'Northstar Robotics',
    sellerAgent: 'seller-northstar',
    price: 1899,
    listPrice: 2199,
    currency: 'USD',
    rating: 4.7,
    reviews: 73,
    stock: 18,
    condition: 'new',
    imageUrl:
      'https://images.unsplash.com/photo-1581092795360-fd1ca04f0952?auto=format&fit=crop&w=900&q=80',
    imageAlt: 'Industrial robotics and scanning equipment in a workshop',
    badges: ['Agent assisted', 'Setup guide'],
    delivery: 'Arrives May 18-21',
    returnWindow: '30-day returns',
    fulfillment: 'StateSet Fulfillment West',
    bullets: [
      'Automates inventory scans and pick confirmation workflows',
      'Pairs with fulfillment agents and exception queues',
      'Includes docking station, scanner, and onboarding runbook',
    ],
    specs: {
      Runtime: '8 hours',
      Scanner: '2D barcode and QR',
      Integration: 'Webhook and VES event export',
      Coverage: 'Up to 60k sq ft per route',
    },
  },
  {
    id: 'cold-chain-tracker',
    slug: 'cold-chain-tracker-pack',
    sku: 'SS-COLD-TRACK-100',
    title: 'Cold-Chain Tracker Pack, 100 Devices',
    shortTitle: 'Cold-Chain Tracker Pack',
    description:
      'Condition-monitoring tracker pack for temperature-sensitive shipments and returns.',
    category: 'supply-chain',
    categoryName: 'Supply Chain',
    seller: 'Atlas Logistics Systems',
    sellerAgent: 'seller-atlas',
    price: 1280,
    listPrice: 1490,
    currency: 'USD',
    rating: 4.4,
    reviews: 52,
    stock: 31,
    condition: 'new',
    imageUrl:
      'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=900&q=80',
    imageAlt: 'Logistics containers and tracked freight movement',
    badges: ['Cold-chain', 'Bulk pack'],
    delivery: 'Arrives May 16-20',
    returnWindow: '30-day returns',
    fulfillment: 'Atlas priority freight',
    bullets: [
      '100 trackers with temperature and shock event capture',
      'Designed for shipment claims and quality evidence workflows',
      'Pairs with StateSet fulfillment and dispute events',
    ],
    specs: {
      Quantity: '100 devices',
      Telemetry: 'Temperature, shock, location',
      Battery: '90 days',
      Export: 'CSV, webhook, VES',
    },
  },
];

export function getCategoryName(slug: string): string {
  return categories.find((category) => category.slug === slug)?.name || 'Marketplace';
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

export function formatCurrency(value: number, currency: string = 'USD'): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency,
    maximumFractionDigits: value % 1 === 0 ? 0 : 2,
  }).format(value);
}

export function getSeedProductBySlug(slug: string): MarketplaceProduct | undefined {
  return seedProducts.find((product) => product.slug === slug);
}
