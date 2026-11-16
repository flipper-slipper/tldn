/** Readable, offline architecture exports. Connections never overlap component captions. */
import type { ComputedView, ViewEdge, ViewNode } from '../engine/types';

const PAGE_W = 1190;
const PAGE_H = 842;
const MARGIN = 54;
const FOOTER = 'VibeBlocks · AI-generated architecture; verify connections against source code';
type Rect = { x: number; y: number; w: number; h: number };
type Caption = { label: string; rect: Rect };

function makePage(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = PAGE_W * 2; canvas.height = PAGE_H * 2;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser cannot create an export canvas.');
  ctx.scale(2, 2);
  ctx.fillStyle = '#ffffff'; ctx.fillRect(0, 0, PAGE_W, PAGE_H);
  return { canvas, ctx };
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines = Infinity): string[] {
  const result: string[] = [];
  let current = '';
  // Break even very long paths/identifiers, not only whitespace-delimited sentences.
  for (const word of (text || '').split(/\s+/).filter(Boolean)) {
    if (current && ctx.measureText(`${current} ${word}`).width > maxWidth) {
      result.push(current);
      current = '';
    }
    if (ctx.measureText(word).width > maxWidth) {
      for (const character of word) {
        if (current && ctx.measureText(current + character).width > maxWidth) {
          result.push(current);
          current = '';
        }
        current += character;
      }
    } else current = current ? `${current} ${word}` : word;
  }
  if (current) result.push(current);
  if (result.length <= maxLines) return result;
  const clipped = result.slice(0, maxLines);
  let last = clipped[maxLines - 1];
  while (last && ctx.measureText(`${last}…`).width > maxWidth) last = last.slice(0, -1);
  clipped[maxLines - 1] = `${last}…`;
  return clipped;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 10) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2));
}

function intersects(a: Rect, b: Rect, padding = 8): boolean {
  return a.x < b.x + b.w + padding && a.x + a.w + padding > b.x &&
    a.y < b.y + b.h + padding && a.y + a.h + padding > b.y;
}

function endpoint(node: ViewNode, other: ViewNode) {
  const x = node.x + node.w / 2, y = node.y + node.h / 2;
  const dx = other.x + other.w / 2 - x, dy = other.y + other.h / 2 - y;
  if (Math.abs(dx / node.w) > Math.abs(dy / node.h)) return { x: x + Math.sign(dx) * node.w / 2, y };
  return { x, y: y + Math.sign(dy) * node.h / 2 };
}

function drawFooter(ctx: CanvasRenderingContext2D, note?: string) {
  ctx.fillStyle = '#e5e7eb'; ctx.fillRect(MARGIN, PAGE_H - 48, PAGE_W - MARGIN * 2, 1);
  ctx.font = '12px Arial, sans-serif'; ctx.textAlign = 'left'; ctx.fillStyle = '#737782';
  ctx.fillText(note || FOOTER, MARGIN, PAGE_H - 24);
}

function drawNode(ctx: CanvasRenderingContext2D, n: ViewNode, sx: (x: number) => number, sy: (y: number) => number, scale: number) {
  const nx = sx(n.x), ny = sy(n.y), nw = n.w * scale, nh = n.h * scale;
  if (nw <= 0 || nh <= 0) return;
  ctx.save();
  ctx.strokeStyle = n.status === 'removed' ? '#ae3535' : n.status === 'proposed' ? '#5555c1' : n.status === 'changed' ? '#a65b12' : n.kind === 'external' ? '#777782' : '#3b3b41';
  ctx.lineWidth = n.frame ? 1.4 : 2;
  if (n.frame || n.kind === 'external' || n.status === 'proposed') ctx.setLineDash([6, 5]);
  ctx.fillStyle = n.frame ? '#fafbfc' : n.status === 'proposed' ? '#f0f0ff' : n.kind === 'person' ? '#f2f2f3' : '#ffffff';
  roundRect(ctx, nx, ny, nw, nh); ctx.fill(); ctx.stroke(); ctx.setLineDash([]);
  const pad = Math.max(6, Math.min(15, 14 * scale));
  const fontSize = Math.max(10, Math.min(20, 23 * scale));
  ctx.fillStyle = '#202025'; ctx.font = `bold ${fontSize}px Arial, sans-serif`;
  ctx.textAlign = 'left';
  const names = wrap(ctx, n.name, Math.max(16, nw - pad * 2), n.frame ? 1 : 2);
  let textY = ny + pad + fontSize;
  // Clip *inside* the component; text must never protrude into adjacent components.
  ctx.save(); ctx.beginPath(); ctx.rect(nx + 2, ny + 2, Math.max(1, nw - 4), Math.max(1, nh - 4)); ctx.clip();
  for (const line of names) { ctx.fillText(line, nx + pad, textY); textY += fontSize * 1.18; }
  if (!n.frame) {
    ctx.font = `${Math.max(9, fontSize * 0.68)}px Arial, sans-serif`;
    ctx.fillStyle = '#61616a';
    for (const line of wrap(ctx, n.description || n.technology || '', Math.max(16, nw - pad * 2), 3)) {
      if (textY + 7 > ny + nh - pad / 2) break;
      ctx.fillText(line, nx + pad, textY + 6); textY += fontSize * 0.8;
    }
    if (n.status) { ctx.fillStyle = '#494995'; ctx.font = `bold ${Math.max(9, fontSize * 0.65)}px Arial, sans-serif`; ctx.fillText(n.status.toUpperCase(), nx + pad, ny + nh - pad); }
  }
  ctx.restore();
  ctx.restore();
}

/** Only place captions in free page space, never over a component, frame heading, or another caption. */
export function layoutExportCaptions(
  edges: Array<{ label: string; midpoint: { x: number; y: number } }>,
  occupied: Rect[],
  measure: (label: string) => number,
  page: Rect = { x: MARGIN, y: 70, w: PAGE_W - MARGIN * 2, h: PAGE_H - 140 },
): Caption[] {
  const placed: Caption[] = [];
  const obstacles = [...occupied];
  for (const edge of edges) {
    if (!edge.label.trim()) continue;
    const label = edge.label.length > 29 ? `${edge.label.slice(0, 28).trimEnd()}…` : edge.label;
    const w = measure(label) + 18, h = 23;
    const x = edge.midpoint.x, y = edge.midpoint.y;
    const locations = [
      { x, y: y - 25 }, { x, y: y + 25 },
      { x: x + w / 2 + 15, y }, { x: x - w / 2 - 15, y },
      { x, y: y - 48 }, { x, y: y + 48 },
    ];
    for (const pos of locations) {
      const rect = { x: pos.x - w / 2, y: pos.y - h / 2, w, h };
      if (rect.x < page.x || rect.y < page.y || rect.x + w > page.x + page.w || rect.y + h > page.y + page.h) continue;
      if (obstacles.some((o) => intersects(rect, o, 9))) continue;
      placed.push({ rect, label });
      obstacles.push(rect);
      break;
    }
  }
  return placed;
}

function renderDiagram(view: ComputedView): HTMLCanvasElement {
  const { canvas, ctx } = makePage();
  ctx.fillStyle = '#1d1d1f'; ctx.font = 'bold 24px Arial, sans-serif'; ctx.textAlign = 'left';
  ctx.fillText(view.title, MARGIN, 42);
  ctx.fillStyle = '#7b7b84'; ctx.font = '12px Arial, sans-serif';
  ctx.fillText('Architecture overview · Full relationship details follow on the next page(s)', MARGIN, 63);
  drawFooter(ctx);

  const { x, y, w, h } = view.bounds;
  const scale = Math.min((PAGE_W - MARGIN * 2) / Math.max(w, 1), (PAGE_H - 160) / Math.max(h, 1), 1.35);
  const originX = (PAGE_W - w * scale) / 2 - x * scale;
  const originY = 75 + (PAGE_H - 175 - h * scale) / 2 - y * scale;
  const sx = (v: number) => originX + v * scale;
  const sy = (v: number) => originY + v * scale;
  const byId = new Map(view.nodes.map((n) => [n.id, n]));

  // First draw frames, then relationships, then component cards. This preserves
  // arrows inside frames while keeping arrows behind the card text.
  for (const n of view.nodes.filter((n) => n.frame)) drawNode(ctx, n, sx, sy, scale);
  const edgeMidpoints: Array<{ label: string; midpoint: { x: number; y: number } }> = [];
  for (const e of view.edges) {
    const a = byId.get(e.from), b = byId.get(e.to);
    if (!a || !b) continue;
    const p = endpoint(a, b), q = endpoint(b, a);
    const x1 = sx(p.x), y1 = sy(p.y), x2 = sx(q.x), y2 = sy(q.y);
    ctx.save(); ctx.strokeStyle = e.status === 'proposed' ? '#4c4cbb' : e.status === 'removed' ? '#a12d2d' : '#676772';
    ctx.fillStyle = ctx.strokeStyle; ctx.lineWidth = 2;
    if (e.status === 'proposed' || e.status === 'removed' || e.kind === 'external') ctx.setLineDash([7, 5]);
    ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.setLineDash([]);
    const angle = Math.atan2(y2 - y1, x2 - x1);
    ctx.beginPath(); ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - 10 * Math.cos(angle - 0.45), y2 - 10 * Math.sin(angle - 0.45));
    ctx.lineTo(x2 - 10 * Math.cos(angle + 0.45), y2 - 10 * Math.sin(angle + 0.45));
    ctx.closePath(); ctx.fill(); ctx.restore();
    edgeMidpoints.push({ label: e.label, midpoint: { x: (x1 + x2) / 2, y: (y1 + y2) / 2 } });
  }
  for (const n of view.nodes.filter((n) => !n.frame)) drawNode(ctx, n, sx, sy, scale);

  const obstacles: Rect[] = view.nodes.filter((n) => !n.frame).map((n) => ({
    x: sx(n.x), y: sy(n.y), w: n.w * scale, h: n.h * scale,
  }));
  // A frame is *not* an obstacle for labels, but its title is.
  for (const n of view.nodes.filter((n) => n.frame)) obstacles.push({
    x: sx(n.x), y: sy(n.y), w: Math.min(n.w * scale, Math.max(90, n.name.length * 13 * scale)), h: 32,
  });
  ctx.font = '12px Arial, sans-serif';
  const captions = layoutExportCaptions(edgeMidpoints, obstacles, (s) => ctx.measureText(s).width);
  for (const { rect, label } of captions) {
    ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#dedee3'; ctx.lineWidth = 1;
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, 5); ctx.fill(); ctx.stroke();
    ctx.textAlign = 'center'; ctx.fillStyle = '#3f434b'; ctx.fillText(label, rect.x + rect.w / 2, rect.y + 16);
  }
  return canvas;
}

/** Full connection information is on its own pages so dense diagrams never sacrifice readability. */
function renderConnectionPages(view: ComputedView): HTMLCanvasElement[] {
  if (!view.edges.length) return [];
  const pages: HTMLCanvasElement[] = [];
  let ctx: CanvasRenderingContext2D;
  let y = 0;
  const startPage = () => {
    const page = makePage();
    ctx = page.ctx; pages.push(page.canvas);
    ctx.textAlign = 'left'; ctx.fillStyle = '#1d1d1f'; ctx.font = 'bold 24px Arial, sans-serif';
    ctx.fillText(`Relationships · ${view.title}`, MARGIN, 42);
    ctx.font = '13px Arial, sans-serif'; ctx.fillStyle = '#707680';
    ctx.fillText('Complete connection descriptions, separated from the diagram to avoid overlaps', MARGIN, 65);
    drawFooter(ctx);
    y = 98;
  };
  startPage();
  const nodes = new Map(view.nodes.map((n) => [n.id, n]));
  for (let index = 0; index < view.edges.length; index++) {
    const edge: ViewEdge = view.edges[index];
    const from = nodes.get(edge.from)?.name || edge.from;
    const to = nodes.get(edge.to)?.name || edge.to;
    ctx.font = 'bold 17px Arial, sans-serif';
    const heading = wrap(ctx, `${from}  →  ${to}`, PAGE_W - 2 * MARGIN - 75);
    ctx.font = '14px Arial, sans-serif';
    const detail = wrap(ctx, edge.label || 'Connection', PAGE_W - 2 * MARGIN - 75);
    const tech = edge.technology ? wrap(ctx, `Technology: ${edge.technology}`, PAGE_W - 2 * MARGIN - 75) : [];
    const required = 34 + heading.length * 23 + detail.length * 20 + tech.length * 18;
    if (y + required > PAGE_H - 72) startPage();
    ctx.fillStyle = '#edf2f7'; roundRect(ctx, MARGIN, y + 1, 42, 30, 7); ctx.fill();
    ctx.fillStyle = '#374151'; ctx.textAlign = 'center'; ctx.font = 'bold 13px Arial, sans-serif';
    ctx.fillText(String(index + 1).padStart(2, '0'), MARGIN + 21, y + 21);
    ctx.textAlign = 'left';
    let lineY = y + 19;
    ctx.font = 'bold 17px Arial, sans-serif'; ctx.fillStyle = '#20232a';
    for (const line of heading) { ctx.fillText(line, MARGIN + 60, lineY); lineY += 23; }
    ctx.font = '14px Arial, sans-serif'; ctx.fillStyle = '#414651';
    for (const line of detail) { ctx.fillText(line, MARGIN + 60, lineY); lineY += 20; }
    ctx.font = '12px Arial, sans-serif'; ctx.fillStyle = '#6b7280';
    for (const line of tech) { ctx.fillText(line, MARGIN + 60, lineY); lineY += 18; }
    y += required;
    ctx.fillStyle = '#e6e8ed'; ctx.fillRect(MARGIN + 60, y - 2, PAGE_W - 2 * MARGIN - 60, 1);
  }
  return pages;
}

function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = filename; a.style.display = 'none';
  document.body.appendChild(a); a.click(); a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export async function exportCurrentPng(view: ComputedView) {
  const canvas = renderDiagram(view);
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => b ? resolve(b) : reject(new Error('Could not encode the image.')), 'image/png'));
  saveBlob(blob, `vibeblocks-${view.id.replace(/[^a-zA-Z0-9-]/g, '-')}.png`);
}

/** Export one diagram and any relationship index pages per view, with no external libraries. */
export async function exportAllPdf(views: ComputedView[]) {
  if (!views.length) throw new Error('There are no diagrams to export.');
  const te = new TextEncoder();
  const chunks: Uint8Array[] = [];
  let length = 0;
  const offsets: number[] = [0];
  const append = (v: string | Uint8Array) => { const bytes = typeof v === 'string' ? te.encode(v) : v; chunks.push(bytes); length += bytes.byteLength; };
  const obj = (n: number, body: string | Uint8Array) => {
    offsets[n] = length;
    append(`${n} 0 obj\n`); append(body); append('\nendobj\n');
  };
  const rendered = views.flatMap((view) => [renderDiagram(view), ...renderConnectionPages(view)]);
  append('%PDF-1.4\n%VibeBlocks\n');
  const pages = rendered.map((_, i) => ({ page: 3 + i * 3, content: 4 + i * 3, image: 5 + i * 3 }));
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((p) => `${p.page} 0 R`).join(' ')}] >>`);
  for (let i = 0; i < rendered.length; i++) {
    const c = rendered[i];
    const raw = atob(c.toDataURL('image/jpeg', 0.93).split(',')[1]);
    const jpeg = Uint8Array.from(raw, (ch) => ch.charCodeAt(0));
    const { page, content, image } = pages[i];
    obj(page, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /XObject << /Im0 ${image} 0 R >> >> /Contents ${content} 0 R >>`);
    const stream = 'q\n842 0 0 595 0 0 cm\n/Im0 Do\nQ\n';
    obj(content, `<< /Length ${te.encode(stream).length} >>\nstream\n${stream}endstream`);
    offsets[image] = length;
    append(`${image} 0 obj\n<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
    append(jpeg); append('\nendstream\nendobj\n');
  }
  const xrefAt = length;
  append(`xref\n0 ${3 + 3 * rendered.length}\n0000000000 65535 f \n`);
  for (let i = 1; i < 3 + 3 * rendered.length; i++) append(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  append(`trailer\n<< /Size ${3 + 3 * rendered.length} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF`);
  saveBlob(new Blob(chunks as BlobPart[], { type: 'application/pdf' }), 'vibeblocks-architecture.pdf');
}
