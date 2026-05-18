import { colors, bg, badge, box, stars, truncate, joinColumns } from './ansi.mjs';
import { money } from './format.mjs';

export function discountPercent(product) {
  if (!product?.listPrice || product.listPrice <= product.price) return 0;
  return Math.round(((product.listPrice - product.price) / product.listPrice) * 100);
}

export function priceLine(product) {
  const discount = discountPercent(product);
  const current = `${colors.yellow}${money(product.price, product.currency)}${colors.reset}`;
  if (!discount) return current;
  return `${current} ${colors.dim}was ${money(product.listPrice, product.currency)}${colors.reset} ${badge(`${discount}% off`, colors.red)}`;
}

export function productPalette(product) {
  const category = product?.category || '';
  if (category === 'compute') return [27, 33, 39, 45];
  if (category === 'infrastructure') return [58, 64, 70, 76];
  if (category === 'manufacturing') return [130, 166, 172, 208];
  if (category === 'security') return [54, 90, 99, 141];
  if (category === 'supply-chain') return [23, 29, 35, 41];
  return [24, 30, 36, 42];
}

export function productArt(product, width = 18, height = 7) {
  const palette = productPalette(product);
  const lines = [];
  for (let y = 0; y < height; y += 1) {
    let line = '';
    for (let x = 0; x < width; x += 1) {
      const wave = Math.floor((x * 1.7 + y * 2.3 + product.sku.length) % palette.length);
      const stripe = (x + y) % 7 === 0 ? palette[(wave + 2) % palette.length] : palette[wave];
      line += `${bg(stripe)} ${colors.reset}`;
    }
    lines.push(line);
  }
  return lines;
}

export function productCard(product, width, selected = false) {
  const accent = selected ? colors.yellow : colors.cyan;
  const art = productArt(product, 14, 6);
  const infoWidth = Math.max(20, width - 24);
  const badges = (product.badges || []).slice(0, 2).map((item) => badge(item, colors.green)).join(' ');
  const extra = [];
  if (product.__saved) extra.push(badge('saved', colors.magenta));
  if (product.__compare) extra.push(badge('compare', colors.yellow));
  if (product.__priceAlertTriggered) extra.push(badge('target hit', colors.red));
  else if (product.__priceAlert) extra.push(badge('price alert', colors.blue));
  const stockState = product.stock > 10 ? `${colors.green}In stock${colors.reset}` : product.stock > 0 ? `${colors.yellow}${product.stock} left${colors.reset}` : `${colors.red}Out${colors.reset}`;
  const info = [
    `${colors.bold}${truncate(product.title, infoWidth)}${colors.reset}`,
    `${colors.dim}${truncate(product.seller, infoWidth)}${colors.reset}`,
    `${priceLine(product)}  ${stars(product.rating)} ${colors.dim}${product.reviews || 0}${colors.reset}`,
    `${stockState}  ${colors.dim}${product.delivery || ''}${colors.reset}`,
    truncate([badges, ...extra].filter(Boolean).join(' '), infoWidth),
    `${colors.dim}${truncate(product.sku, infoWidth)}${colors.reset}`,
  ];
  return box(selected ? 'Selected listing' : 'Listing', joinColumns(art, info, 2), width, accent);
}

export function productSearchText(product) {
  return [
    product.title,
    product.shortTitle,
    product.description,
    product.seller,
    product.sku,
    product.category,
    product.categoryName,
    ...(product.badges || []),
  ]
    .join(' ')
    .toLowerCase();
}

export function productScore(product, term = '') {
  const search = productSearchText(product);
  const tokens = term
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.trim())
    .filter(Boolean);
  let score = 0;
  for (const token of tokens) {
    if (product.sku?.toLowerCase() === token) score += 80;
    if (product.title?.toLowerCase().includes(token)) score += 24;
    if (product.shortTitle?.toLowerCase().includes(token)) score += 28;
    if (product.category?.toLowerCase() === token || product.categoryName?.toLowerCase().includes(token)) score += 18;
    if (search.includes(token)) score += 8;
  }
  score += Number(product.rating || 0) * 4;
  score += Math.min(20, Number(product.reviews || 0) / 20);
  score += product.stock > 0 ? Math.min(16, Number(product.stock || 0) / 5) : -40;
  score += product.badges?.includes('Agent verified') ? 8 : 0;
  score += discountPercent(product) / 4;
  return score;
}

export function productSignalProfile(product) {
  return [
    Number(product.rating || 0) * 20,
    Math.min(100, Number(product.reviews || 0) / 4),
    Math.min(100, Number(product.stock || 0) * 2),
    product.badges?.includes('Agent verified') ? 92 : 45,
    Math.min(100, discountPercent(product) * 4),
  ];
}

export function formatProductSummary(product) {
  return `${product.shortTitle || product.title} (${product.sku}) - ${money(product.price, product.currency)}, ${product.stock} available, ${product.rating}/5`;
}

export function promotionValueLabel(promotion) {
  if (promotion?.percentageOff) {
    return `${Math.round(Number(promotion.percentageOff) * 100)}% off`;
  }
  if (promotion?.fixedAmountOff) {
    return `${money(promotion.fixedAmountOff, promotion.currency)} off`;
  }
  if (String(promotion?.promotionType || '').includes('free')) {
    return 'free shipping';
  }
  return 'promotion';
}

export function promotionCode(promotion) {
  return String(promotion?.couponCode || promotion?.code || '').toUpperCase();
}

export function bundleSearchText(bundle) {
  return [
    bundle.id,
    bundle.title,
    bundle.badge,
    bundle.description,
    bundle.promoCode,
    ...(bundle.skus || []),
  ]
    .join(' ')
    .toLowerCase();
}
