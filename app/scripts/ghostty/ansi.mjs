export const colors = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  magenta: '\x1b[35m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
  gray: '\x1b[90m',
  bgBlack: '\x1b[40m',
  bgRed: '\x1b[41m',
  bgGreen: '\x1b[42m',
  bgBlue: '\x1b[44m',
  bgMagenta: '\x1b[45m',
  bgCyan: '\x1b[46m',
  bgWhite: '\x1b[47m',
  bgYellow: '\x1b[43m',
};

export function fg(code) {
  return `\x1b[38;5;${code}m`;
}

export function bg(code) {
  return `\x1b[48;5;${code}m`;
}

export function stripAnsi(value) {
  return String(value).replace(/\x1b(?:[@-Z\\-_]|\[[0-?]*[ -/]*[@-~])/g, '');
}

export function visibleLength(value) {
  return stripAnsi(value).length;
}

export function truncate(value, width) {
  const text = String(value);
  if (width <= 0 || visibleLength(text) <= width) {
    return text;
  }

  let output = '';
  let visible = 0;
  let index = 0;
  while (index < text.length && visible < width - 1) {
    if (text[index] === '\x1b') {
      const end = text.indexOf('m', index);
      if (end >= 0) {
        output += text.slice(index, end + 1);
        index = end + 1;
        continue;
      }
    }
    output += text[index];
    visible += 1;
    index += 1;
  }
  return `${output}${colors.reset}…`;
}

export function pad(value, width) {
  const text = String(value);
  const missing = width - visibleLength(text);
  return missing > 0 ? `${text}${' '.repeat(missing)}` : truncate(text, width);
}

export function wrapText(value, width, maxLines = Infinity) {
  const words = stripAnsi(value).split(/\s+/).filter(Boolean);
  const lines = [];
  let current = '';
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (visibleLength(next) > width && current) {
      lines.push(current);
      current = word;
    } else {
      current = next;
    }
    if (lines.length >= maxLines) break;
  }
  if (current && lines.length < maxLines) lines.push(current);
  return lines.length > 0 ? lines : [''];
}

export function badge(value, color = colors.cyan) {
  return `${color}${colors.bold}[${value}]${colors.reset}`;
}

export function stars(rating = 0) {
  const rounded = Math.round(Number(rating || 0));
  return `${colors.yellow}${'★'.repeat(Math.max(0, rounded))}${colors.gray}${'☆'.repeat(Math.max(0, 5 - rounded))}${colors.reset}`;
}

export function progressBar(value, max, width, color = colors.green) {
  const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
  const filled = Math.round(width * pct);
  return `${color}${'█'.repeat(filled)}${colors.gray}${'░'.repeat(Math.max(0, width - filled))}${colors.reset}`;
}

export function sparkline(values, color = colors.cyan) {
  if (!values.length) return '';
  const blocks = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  return `${color}${values
    .map((value) => blocks[Math.max(0, Math.min(blocks.length - 1, Math.round(((value - min) / span) * (blocks.length - 1))))])
    .join('')}${colors.reset}`;
}

export function box(title, bodyLines, width, accent = colors.cyan) {
  const inner = Math.max(8, width - 4);
  const cleanTitle = ` ${title} `;
  const topFill = Math.max(0, inner - visibleLength(cleanTitle));
  const top = `${accent}╭${cleanTitle}${'─'.repeat(topFill)}╮${colors.reset}`;
  const bottom = `${accent}╰${'─'.repeat(inner)}╯${colors.reset}`;
  const body = bodyLines.map((line) => `${accent}│${colors.reset} ${pad(line, inner - 2)} ${accent}│${colors.reset}`);
  return [top, ...body, bottom];
}

export function joinColumns(leftLines, rightLines, gap = 2) {
  const leftWidth = Math.max(0, ...leftLines.map(visibleLength));
  const rows = Math.max(leftLines.length, rightLines.length);
  const lines = [];
  for (let index = 0; index < rows; index += 1) {
    lines.push(`${pad(leftLines[index] || '', leftWidth)}${' '.repeat(gap)}${rightLines[index] || ''}`);
  }
  return lines;
}

export function segmentedRail(items, active, labeler = (value) => value) {
  return items
    .map((item) =>
      item === active
        ? `${colors.bold}${colors.bgCyan}${colors.white} ${labeler(item)} ${colors.reset}`
        : `${colors.dim}${labeler(item)}${colors.reset}`,
    )
    .join(`${colors.gray} / ${colors.reset}`);
}
