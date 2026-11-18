import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ComputedView, ViewEdge, ViewNode, Views, MapInsight } from '../engine/types';
import type { Component, Model, Relationship } from '../model/schema';
import type { Host } from './host';
import { helpFor } from '../help';
import { exportAllPdf, exportCurrentPng } from './export';
import { routeEdges } from './geometry';
import { positionEdgeLabels } from './label-layout';

type Sel = { type: 'node' | 'edge'; id: string } | null;
interface CodeOpen { component: string; ref: number }
interface Notice { id: string; title: string; text: string }

const LEVEL = { context: 1, containers: 2, components: 3 } as const;
const LEVEL_NAME = ['', 'Context', 'Container', 'Component', 'Code'];
const KIND_LABEL: Record<string, string> = { person: 'Person', system: 'Software system', external: 'External system', container: 'Container', component: 'Component' };

export function MapApp({ host }: { host: Host }) {
  const [data, setData] = useState<Views | null>(null);
  const [empty, setEmpty] = useState<{ errors?: any[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [viewId, setViewId] = useState('context');
  const [sel, setSel] = useState<Sel>(null);
  const [code, setCode] = useState<CodeOpen | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [help, setHelp] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [fitTick, setFitTick] = useState(0);
  const [zoomAction, setZoomAction] = useState<{ direction: 1 | -1; seq: number } | null>(null);
  // Deliberately fixed by default: scrolling the page cannot knock the diagram out of place.
  const [panEnabled, setPanEnabled] = useState(false);
  const [spotlight, setSpotlight] = useState<{ id: string; seq: number } | null>(null);
  const [activeInsight, setActiveInsight] = useState<string | null>(null);
  const navReady = useRef(false);
  const restoring = useRef(false);
  const [chat, setChat] = useState<ChatMsg[]>([]);
  // the side panel's width (or height, when it sits under the map), dragged from its edge
  const [panelSize, setPanelSizeState] = useState<number | null>(() => { try { return Number(localStorage.getItem('vb-panel')) || null; } catch { return null; } });
  const setPanelSize = (n: number) => { setPanelSizeState(n); try { localStorage.setItem('vb-panel', String(Math.round(n))); } catch { /* private window */ } };
  const stacked = () => matchMedia('(max-width: 1100px)').matches;
  const resize = useRef<{ start: number; size: number; stacked: boolean } | null>(null);
  const [chatBusy, setChatBusy] = useState(false);
  const last = useRef('');
  const pinch = useRef(0);
  // after any level change, ignore the rest of that pinch: one pinch moves one level
  const settle = useRef(0);
  const settling = () => {
    if (Date.now() >= settle.current) return false;
    settle.current = Math.max(settle.current, Date.now() + 300); // still pinching: keep waiting for the fingers to stop
    return true;
  };
  useEffect(() => { settle.current = Date.now() + 600; pinch.current = 0; }, [viewId, code]);

  // A pinch arrives as ctrl+wheel; without this the browser zooms the whole page instead of the map.
  // Scrolling over the diagram zooms the map, so it must not reach the page as well (Safari would
  // bounce the whole page). Scrolling the code view and the side panel still works.
  useEffect(() => {
    const stop = (e: WheelEvent) => {
      const at = e.target as Element | null;
      if ((e.ctrlKey && at?.closest?.('.stage')) || at?.closest?.('.canvas')) e.preventDefault();
    };
    window.addEventListener('wheel', stop, { passive: false });
    return () => window.removeEventListener('wheel', stop);
  }, []);

  const flash = useCallback((t: string) => { setToast(t); setTimeout(() => setToast(null), 3500); }, []);
  useEffect(() => {
    const on = (e: Event) => flash((e as CustomEvent<string>).detail);
    window.addEventListener('vb-toast', on);
    return () => window.removeEventListener('vb-toast', on);
  }, [flash]);

  const load = useCallback(async (first = false) => {
    try {
      const r: any = await host.call('get_views');
      const key = JSON.stringify(r);
      if (key === last.current) return;
      last.current = key;
      setError(null);
      if (r.empty) { setEmpty(r); setData(null); return; }
      setEmpty(null);
      setData(r);
      if (first && host.focus) {
        const target = r.views.find((v: ComputedView) => v.scope === host.focus || v.id === host.focus);
        if (target) setViewId(target.id);
      }
    } catch (e) { setError((e as Error).message); }
  }, [host]);

  useEffect(() => {
    load(true);
    const t = setInterval(() => { if (!document.hidden) load(); }, 3000);
    return () => clearInterval(t);
  }, [load]);

  // Fetch every component's code in the background once the map is here, so going down to the code
  // level is instant instead of waiting on a round trip through the host.
  useEffect(() => {
    if (!data) return;
    const refs = data.model.containers.flatMap((c) => c.components.flatMap((k) => k.code));
    let stop = false;
    (async () => {
      for (const r of refs) {
        if (stop) return;
        const key = codeKey(r.file, r.symbol);
        if (!codeCache.has(key)) await host.call('read_code', { file: r.file, symbol: r.symbol }).then((x) => codeCache.set(key, x), () => {});
      }
    })();
    return () => { stop = true; };
  }, [data, host]);

  const view = data?.views.find((v) => v.id === viewId) ?? data?.views[0];
  const model = data?.model;
  useEffect(() => { if (data && !data.views.some((v) => v.id === viewId)) setViewId('context'); }, [data, viewId]);

  // The browser's history represents actual map levels, including the code level.
  // Preserve the authentication token in location.search; never put it in the hash.
  useEffect(() => {
    if (!data || (host.kind !== 'browser' && host.kind !== 'dev')) return;
    const valid = (id: string) => data.views.some((v) => v.id === id);
    const restore = () => {
      const state = window.history.state?.vibeblocks as { view: string; code: CodeOpen | null } | undefined;
      const fromHash = new URLSearchParams(location.hash.slice(1)).get('vb');
      const id = state?.view && valid(state.view) ? state.view : fromHash && valid(fromHash) ? fromHash : 'context';
      restoring.current = true;
      setViewId(id);
      setCode(state?.view === id ? state.code : null);
      setSel(null);
    };
    if (!navReady.current) {
      navReady.current = true;
      if (window.history.state?.vibeblocks || new URLSearchParams(location.hash.slice(1)).has('vb')) restore();
      else window.history.replaceState({ ...window.history.state, vibeblocks: { view: viewId, code: null } }, '', location.href);
    }
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, [data, host.kind]); // page history is only available in browser and dev surfaces

  useEffect(() => {
    if (!navReady.current || !data) return;
    if (restoring.current) { restoring.current = false; return; }
    const prev = window.history.state?.vibeblocks as { view: string; code: CodeOpen | null } | undefined;
    if (prev?.view === viewId && JSON.stringify(prev.code) === JSON.stringify(code)) return;
    const hash = new URLSearchParams({ vb: viewId });
    window.history.pushState({ ...window.history.state, vibeblocks: { view: viewId, code } }, '', `${location.pathname}${location.search}#${hash}`);
  }, [viewId, code, data]);

  const goView = (id: string) => { setViewId(id); setSel(null); setCode(null); setNotice(null); };
  const goCode = (component: string, ref = 0) => { setSel(null); setCode({ component, ref }); setNotice(null); };
  const navigateTarget = (target: Sel) => {
    if (!target || !data) return;
    const has = (v: ComputedView) => target.type === 'node' ? v.nodes.some((n) => n.id === target.id) : v.edges.some((e) => e.id === target.id);
    const destination = (view && has(view) ? view : data.views.find(has));
    if (destination) { setViewId(destination.id); setCode(null); setSel(target); setActiveInsight(null); setSpotlight((prev) => ({ id: target.id, seq: (prev?.seq ?? 0) + 1 })); setNotice(null); }
    else flash('This connection is not drawn on the current map.');
  };
  const comp = code && model ? findComponent(model, code.component) : null;
  const insights = data?.insights ?? [];
  const showInsight = (item: MapInsight) => { navigateTarget({ type: item.target.type, id: item.target.id }); setActiveInsight(item.id); };
  const insight = insights.find((it) => it.id === activeInsight);

  const crumbs = useMemo(() => {
    if (!model || !view) return [];
    const out: { label: string; go?: () => void }[] = [{ label: 'Context', go: () => goView('context') }];
    if (view.level !== 'context' || code) out.push({ label: model.system.name, go: () => goView('containers') });
    if (view.level === 'components') out.push({ label: model.containers.find((c) => c.id === view.scope)?.name ?? '', go: () => goView(view.id) });
    if (comp) out.push({ label: comp.component.name });
    return out;
  }, [model, view, comp]);

  if (error && !data) return <div className="center"><div className="card"><h3>VibeBlocks could not load the map</h3><p>{error}</p><p>Check that your project is open and the VibeBlocks server is running.</p><button className="btn dark" onClick={() => { setError(null); void load(true); }}>Retry loading</button></div></div>;
  if (empty) return <EmptyState errors={empty.errors} host={host} onRetry={() => void load(true)} />;
  if (!data || !view || !model) return <div className="center muted">Loading map…</div>;

  const level = comp ? 4 : LEVEL[view.level];
  const zoomOut = () => {
    if (notice) return setNotice(null);
    if (code) return setCode(null);
    if (view.level === 'components') return goView('containers');
    if (view.level === 'containers') return goView('context');
  };
  const open = (n: ViewNode) => {
    if (n.zoomTo) return goView(n.zoomTo);
    if (n.kind === 'component') {
      const c = findComponent(model, n.id);
      if (c && c.component.code.length && n.status !== 'proposed') { return goCode(n.id); }
      return setNotice({ id: n.id, title: n.status === 'proposed' ? `${n.name} is not built yet` : `No code linked to ${n.name}`, text: n.status === 'proposed' ? 'This component is part of the open proposal. Its code will exist once the agent implements the change.' : 'This component does not point at any code yet. Ask the agent to link it.' });
    }
    if (n.kind === 'external') return setNotice({ id: n.id, title: `No source code for ${n.name}`, text: `${n.name} is an external system, so there is no code for it in ${model.system.name}. You can ask the agent where ${model.system.name} talks to it.` });
    if (n.kind === 'person') return setNotice({ id: n.id, title: n.name, text: `${n.name} is a person who uses ${model.system.name}; there is no code behind them.` });
  };

  const ask = (text: string) => host.send(text);
  // In the browser tab, questions go to the map's own chat instead of the host's.
  const askChat = async (text: string) => {
    if (!host.chat || chatBusy) return;
    setChatBusy(true);
    // The outgoing message sent to the agent includes routing IDs and code references.
    // The person-facing chat shows the question, not the internal context prefix.
    const visible = text.replace(/^\[VibeBlocks\]\s*/, '')
      .replace(/^[^\n]*?\(id [^\n]*?\)\.\s+/, '')
      .replace(/^The arrow [^\n]*?\(\"[^\"]*\"\)\.\s+/, '')
      .replace(/^About the [^\n]*? diagram of [^\n]*?\.\s+/, '');
    setChat((m) => [...m, { who: 'you', text: visible }, { who: 'claude', text: '' }]);
    const add = (t: string) => setChat((m) => [...m.slice(0, -1), { ...m[m.length - 1], text: m[m.length - 1].text + t }]);
    const note = (t: string) => setChat((m) => [...m.slice(0, -1), { ...m[m.length - 1], note: t }]);
    try { await host.chat(text, add, note); }
    catch (e) { setChat((m) => [...m.slice(0, -1), { who: 'claude', text: m[m.length - 1].text, error: (e as Error).message }]); throw e; }
    finally { setChatBusy(false); }
  };
  const asker = host.canAsk ? ask : host.chat ? askChat : null;
  const runExport = async (format: 'pdf' | 'png') => {
    if (exporting) return;
    setExporting(true);
    try {
      if (format === 'pdf') await exportAllPdf(data.views);
      else await exportCurrentPng(view);
      flash(format === 'pdf' ? 'All diagrams exported as a PDF.' : 'Current diagram exported as a PNG.');
    } catch (e) { flash(`Export failed: ${(e as Error).message}`); }
    finally { setExporting(false); }
  };
  // pinching out on the code goes back up to the diagram
  const pinchOutOfCode = (e: React.WheelEvent) => {
    if (!e.ctrlKey || e.deltaY <= 0 || settling()) { pinch.current = 0; return; }
    pinch.current += e.deltaY;
    if (pinch.current > 120) { pinch.current = 0; zoomOut(); }
  };

  return (
    <div className="app">
      <header className="top">
        <div className="titles">
          <nav className="crumbs">{crumbs.map((c, i) => (
            <span key={i}>{i > 0 && <span className="sep">›</span>}{c.go && i < crumbs.length - 1 ? <button className="link" onClick={c.go}>{c.label}</button> : <span>{c.label}</span>}</span>
          ))}</nav>
          <h1>{comp ? `${comp.component.name} · ${comp.component.code[code!.ref]?.file ?? 'Code'}` : view.title}</h1>
        </div>
        <div className="right">
          {data.coverage && data.coverage.lines > 0 && <span className="chip" title={`${data.coverage.mapped} of ${data.coverage.lines} lines of code are pointed at by a box on the map`}>
            {Math.floor((data.coverage.mapped / data.coverage.lines) * 100)}% of code on map
          </span>}
          <span className="chip">Level {level} of 4 · {LEVEL_NAME[level]}</span>
          <span className="chip gesture-hint" title="Scroll with two fingers over the map to zoom, or use the zoom buttons.">{panEnabled ? 'Pan enabled · Scroll to zoom' : 'Scroll to zoom'}</span>
          {host.openInBrowser && <button className="btn sm" title="Opens a read-only code and architecture viewer; change the source through your agent" onClick={() => host.openInBrowser!()}>Open in browser · viewer</button>}
          {host.canExpand && <button className="btn sm" title="Bigger" onClick={() => host.expand()}>⤢</button>}
          <button className="btn sm" title="How to use the map" aria-expanded={help} onClick={() => setHelp(!help)}>Help</button>
        </div>
      </header>

      {error && <div className="map-warning" role="alert">The map could not refresh. Showing the last available version. <button className="link" onClick={() => void load(true)}>Retry</button></div>}
      {data.proposal && <ProposalBar key={data.proposal.version ?? data.proposal.summary} summary={data.proposal.summary} version={data.proposal.version} ask={asker} onFeedback={flash} verify={async () => { const latest = await host.call<Views>('get_views'); return latest.proposal?.version === data.proposal?.version && latest.proposal?.summary === data.proposal?.summary; }} />}

      <div className="body">
        <main className="stage">
          <div className="stage-toolbar" role="toolbar" aria-label="Map navigation and export">
            <div className="stage-toolbar-info">
              <span className="map-eyebrow">Architecture explorer</span>
              <span className="map-instruction">{comp ? 'Read-only source · edit through Claude' : 'Click to highlight · open Details for more · scroll to zoom.'}</span>
            </div>
            <div className="map-tools">
              {(view.level !== 'context' || comp) && <button className="btn sm" onClick={zoomOut} title="Return to the previous architecture level">← Back a level</button>}
              {!comp && <>
                <button className="btn sm" onClick={() => setZoomAction((a) => ({ direction: -1, seq: (a?.seq ?? 0) + 1 }))} aria-label="Zoom map out" title="Zoom out">−</button>
                <button className="btn sm" onClick={() => setZoomAction((a) => ({ direction: 1, seq: (a?.seq ?? 0) + 1 }))} aria-label="Zoom map in" title="Zoom in">+</button>
                <button className="btn sm" onClick={() => setFitTick((n) => n + 1)} title="Fit the full diagram into the available space">Fit</button>
                <button className={`btn sm ${panEnabled ? 'toggle-active' : ''}`} aria-pressed={panEnabled} onClick={() => setPanEnabled((v) => !v)} title="Allow click-and-drag movement; scrolling zooms the map">{panEnabled ? 'Pan on' : 'Pan off'}</button>
              </>}
              <span className="map-tools-divider" aria-hidden="true" />
              <button className="btn sm" disabled={exporting} onClick={() => void runExport('png')} title="Save current architecture diagram as a PNG image">PNG</button>
              <button className="btn sm dark" disabled={exporting} onClick={() => void runExport('pdf')} title="Save all diagram levels in a PDF">{exporting ? 'Exporting…' : 'Export PDF'}</button>
              <button className="btn sm" aria-expanded={help} onClick={() => setHelp(!help)} title="Map controls, legends, and help">?</button>
            </div>
          </div>
          <div className="stage-viewport" onWheel={comp ? pinchOutOfCode : undefined}>
            {comp ? (
              <CodeView host={host} model={model} comp={comp} open={code!} setOpen={setCode} />
            ) : (
              <Diagram view={view} sel={sel} setSel={(next) => { setSel(next); if (next) setActiveInsight(null); }} open={open} up={view.level !== 'context' ? zoomOut : undefined} settling={settling} fitTick={fitTick} zoomAction={zoomAction} panEnabled={panEnabled} spotlight={spotlight} insights={insights} onInsightClick={showInsight} />
            )}
            {notice && (
              <div className="overlay"><div className="card">
                <h3>{notice.title}</h3><p>{notice.text}</p>
                <div className="row">
                  <button className="btn dark" onClick={() => setNotice(null)}>Back to diagram</button>
                  {asker && <button className="btn" onClick={() => { asker(contextLine(model, notice.id) + ' Where does our code talk to it, and why?'); setNotice(null); }}>Ask the agent</button>}
                </div>
              </div></div>
            )}

          </div>
        </main>
        <div className="splitter" title="Drag to resize"
          onPointerDown={(e) => {
            const panel = (e.currentTarget.nextElementSibling as HTMLElement).getBoundingClientRect();
            const st = stacked();
            resize.current = { start: st ? e.clientY : e.clientX, size: st ? panel.height : panel.width, stacked: st };
            e.currentTarget.setPointerCapture(e.pointerId);
            document.body.classList.add('resizing');
          }}
          onPointerMove={(e) => {
            const r = resize.current;
            if (!r) return;
            const max = (r.stacked ? window.innerHeight : window.innerWidth) * 0.75;
            setPanelSize(Math.max(r.stacked ? 140 : 240, Math.min(max, r.size + r.start - (r.stacked ? e.clientY : e.clientX))));
          }}
          onPointerUp={() => { resize.current = null; document.body.classList.remove('resizing'); }}
          onDoubleClick={() => { setPanelSizeState(null); try { localStorage.removeItem('vb-panel'); } catch { /* private window */ } }} />
        {help ? (
          <aside className="panel panel-help" style={panelSize ? ({ '--panel-size': `${panelSize}px` } as React.CSSProperties) : undefined} aria-label="Map help">
            <Help host={host} close={() => setHelp(false)} />
          </aside>
        ) : (
          <Panel size={panelSize} views={data.views} model={model} view={view} sel={sel} code={code} ask={asker} chat={host.chat ? { msgs: chat, busy: chatBusy, clear: () => setChat([]) } : null} openCode={goCode} select={navigateTarget} insights={insights} showInsight={showInsight} activeInsight={insight} clearInsight={() => setActiveInsight(null)} />
        )}
      </div>
      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}

// ---------------------------------------------------------------- diagram

type Cam = { x: number; y: number; s: number };

function Diagram({ view, sel, setSel, open, up, settling, fitTick, zoomAction, panEnabled, spotlight, insights, onInsightClick }: { view: ComputedView; sel: Sel; setSel: (s: Sel) => void; open: (n: ViewNode) => void; up?: () => void; settling: () => boolean; fitTick: number; zoomAction: { direction: 1 | -1; seq: number } | null; panEnabled: boolean; spotlight: { id: string; seq: number } | null; insights: MapInsight[]; onInsightClick: (i: MapInsight) => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 800, h: 500 });
  const [hover, setHover] = useState<{ x: number; y: number; title: string; detail: string } | null>(null);
  const hovering = (e: React.MouseEvent | React.FocusEvent, title: string, detail: string) => {
    const bounds = (e.currentTarget as Element).getBoundingClientRect();
    const canvas = box.current?.getBoundingClientRect();
    if (!canvas) return;
    // Tooltip uses canvas-local coordinates: it cannot be displaced by the transformed map.
    const x = ('clientX' in e ? e.clientX : bounds.left + bounds.width / 2) - canvas.left;
    const y = ('clientY' in e ? e.clientY : bounds.top) - canvas.top;
    const estimatedHeight = Math.min(250, 64 + Math.ceil(detail.length / 35) * 19);
    const top = y + 18 + estimatedHeight > canvas.height ? y - estimatedHeight - 14 : y + 18;
    setHover({
      x: Math.max(8, Math.min(canvas.width - 258, x + 18)),
      y: Math.max(8, Math.min(canvas.height - estimatedHeight - 8, top)),
      title, detail,
    });
  };
  // Scrolling, pinching and dragging move the camera directly, like any canvas app: trackpads already
  // send smooth input, and easing on top of it makes the map lag and swing. Only a level change
  // animates, in JS (a CSS transition on the scale would blur the text while it runs).
  const [cam, setCamState] = useState<Cam | null>(null);
  const now = useRef<Cam | null>(null);
  const raf = useRef(0);
  const drag = useRef<{ x: number; y: number; cx: number; cy: number; moved: boolean } | null>(null);
  // "keep going": at the edge of a level the map holds still and the box lights up as you keep scrolling
  const push = useRef<{ dir: 'in' | 'out'; amt: number; id?: string } | null>(null);
  const pushT = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [gauge, setGauge] = useState<{ p: number; dir: 'in' | 'out'; label: string; id?: string } | null>(null);
  // where the next level comes from: it grows out of the point you went in at, or shrinks back when you go up
  const enter = useRef<{ x: number; y: number } | null>(null);
  const prevLevel = useRef(LEVEL[view.level]);
  const PAD = 30;

  useEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => { ro.disconnect(); cancelAnimationFrame(raf.current); };
  }, []);
  const fit = useCallback(() => {
    const b = view.bounds;
    // Always show the *whole* model on entry, including narrow hosted panes.
    // The user can zoom to read small labels; no box should start cut off.
    const s = Math.max(0.05, Math.min((Math.max(1, size.w) - PAD * 2) / Math.max(b.w, 1), (Math.max(1, size.h) - PAD * 2) / Math.max(b.h, 1), 0.9));
    return { s, x: (size.w - b.w * s) / 2 - b.x * s, y: (size.h - b.h * s) / 2 - b.y * s };
  }, [view.bounds, size]);

  // Do not let the map disappear beyond the viewport after zooming, panning or focusing.
  const bound = (t: Cam): Cam => {
    const b = view.bounds;
    const w = b.w * t.s, h = b.h * t.s;
    const minX = size.w - PAD - (b.x + b.w) * t.s;
    const maxX = PAD - b.x * t.s;
    const minY = size.h - PAD - (b.y + b.h) * t.s;
    const maxY = PAD - b.y * t.s;
    return {
      s: t.s,
      x: w <= size.w - 2 * PAD ? (size.w - w) / 2 - b.x * t.s : Math.min(maxX, Math.max(minX, t.x)),
      y: h <= size.h - 2 * PAD ? (size.h - h) / 2 - b.y * t.s : Math.min(maxY, Math.max(minY, t.y)),
    };
  };
  const jump = (t: Cam) => { const limited = bound(t); cancelAnimationFrame(raf.current); raf.current = 0; now.current = limited; setCamState(limited); };
  /** One smooth move from `a` to `b`: scale changes evenly (geometrically) while the point at the
   *  middle of the map travels in a straight line, so nothing swings sideways on the way. */
  const animate = (a: Cam, b: Cam, ms = 300) => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return jump(b);
    jump(a);
    const W = size.w / 2, H = size.h / 2;
    const ca = { x: (W - a.x) / a.s, y: (H - a.y) / a.s }, cb = { x: (W - b.x) / b.s, y: (H - b.y) / b.s };
    const t0 = performance.now();
    const frame = (t: number) => {
      const p = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - p, 3); // ease-out
      const sc = a.s * Math.pow(b.s / a.s, e), cx = ca.x + (cb.x - ca.x) * e, cy = ca.y + (cb.y - ca.y) * e;
      now.current = bound(p < 1 ? { s: sc, x: W - cx * sc, y: H - cy * sc } : b);
      setCamState(now.current);
      raf.current = p < 1 ? requestAnimationFrame(frame) : 0;
    };
    raf.current = requestAnimationFrame(frame);
  };

  // a new level: start zoomed around where you came from, then glide to the fitted view
  useEffect(() => {
    const f = fit(), lv = LEVEL[view.level];
    if (lv !== prevLevel.current && now.current) {
      const at = enter.current ?? { x: size.w / 2, y: size.h / 2 };
      const s0 = f.s * (lv > prevLevel.current ? 0.55 : 1.7);
      animate({ s: s0, x: at.x - (at.x - f.x) * (s0 / f.s), y: at.y - (at.y - f.y) * (s0 / f.s) }, f);
    } else jump(f);
    prevLevel.current = lv;
    enter.current = null;
    push.current = null;
    setGauge(null);
  }, [view.id, fit]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (fitTick) jump(fit()); }, [fitTick]); // Fit map button
  useEffect(() => { if (!zoomAction) return; const current = now.current ?? fit(); const step = zoomAction.direction > 0 ? 1.35 : 1 / 1.35; const s = Math.max(fit().s, Math.min(MAX_ZOOM, current.s * step)); zoomCam(s, size.w / 2, size.h / 2); }, [zoomAction?.seq]);
  useEffect(() => {
    if (!spotlight) return;
    const n = view.nodes.find((x) => x.id === spotlight.id);
    const route = routeEdges(view).get(spotlight.id);
    const target = n ? { x: n.x + n.w / 2, y: n.y + n.h / 2 } : route?.mid;
    if (!target) return;
    const f = fit();
    const s = Math.min(MAX_ZOOM, Math.max(f.s, Math.min(1.35, f.s * 1.65)));
    animate(now.current ?? f, { s, x: size.w / 2 - target.x * s, y: size.h / 2 - target.y * s }, 280);
  }, [spotlight?.seq, view.id]); // focus a component or arrow when a suggestion is clicked
  const c = cam ?? fit();
  const g = now.current ?? c;

  const toScreen = (n: ViewNode) => ({ x: c.x + (n.x + n.w / 2) * c.s, y: c.y + (n.y + n.h / 2) * c.s });
  const openAt = (n: ViewNode, at?: { x: number; y: number }) => { enter.current = at ?? toScreen(n); open(n); };
  const zoomCam = (s: number, px: number, py: number) => jump({ s, x: px - (px - g.x) * (s / g.s), y: py - (py - g.y) * (s / g.s) });

  /** Build up the gauge; true once it is full. Stopping, or turning back, empties it. */
  const charge = (dir: 'in' | 'out', amount: number, label: string, id?: string) => {
    const p0 = push.current && push.current.dir === dir && push.current.id === id ? push.current.amt : 0;
    const amt = p0 + amount;
    clearTimeout(pushT.current);
    if (amt >= PUSH_NEEDED) { push.current = null; setGauge(null); return true; }
    push.current = { dir, amt, id };
    setGauge({ p: amt / PUSH_NEEDED, dir, label, id });
    pushT.current = setTimeout(() => { push.current = null; setGauge(null); }, 450);
    return false;
  };

  const onWheel = (e: React.WheelEvent) => {
    const r = box.current!.getBoundingClientRect();
    const px = e.clientX - r.left, py = e.clientY - r.top;
    // Two-finger scrolling (or a mouse wheel) zooms around the pointer, and so does a pinch, which
    // most browsers send as ctrl+wheel. Mostly-sideways scrolls are ignored.
    setHover(null);
    if (!e.ctrlKey && Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
    pinchBy(Math.max(-60, Math.min(60, e.deltaY)) * 0.01, px, py);
  };
  /** Zoom by a pinch step around (px, py): dy < 0 zooms in, and the scale changes by e^-dy. */
  const pinchBy = (dy: number, px: number, py: number) => {
    if (settling()) return;
    let s = Math.min(MAX_ZOOM, Math.max(0.15, g.s * Math.exp(-dy)));
    // Zoom into a box until it nearly fills the map, then keep going: it opens. Same going up.
    if (dy < 0) {
      const wx = (px - g.x) / g.s, wy = (py - g.y) / g.s;
      const n = view.nodes.find((k) => !k.frame && canDrill(k) && wx >= k.x && wx <= k.x + k.w && wy >= k.y && wy <= k.y + k.h);
      // ...and only after zooming in a fair way, even where a box already fills a small pane
      if (n && s >= fit().s * MIN_ZOOM_IN && (n.w * s > size.w * DRILL_FILL || n.h * s > size.h * DRILL_FILL || s >= MAX_ZOOM)) {
        if (charge('in', -dy, n.zoomTo ? `Keep zooming to open ${n.name}` : `Keep zooming for ${n.name}'s code`, n.id)) return openAt(n, { x: px, y: py });
        s = Math.min(MAX_ZOOM, g.s * Math.exp(-dy * 0.12)); // rubber band: it gives a little, not a lot
      } else if (push.current) { push.current = null; setGauge(null); }
    } else if (up && s < fit().s * UP_FIT) {
      if (charge('out', dy, 'Keep zooming out to go up a level')) { enter.current = { x: px, y: py }; return up(); }
      s = Math.max(0.15, g.s * Math.exp(-dy * 0.12));
    } else if (push.current) { push.current = null; setGauge(null); }
    zoomCam(s, px, py);
  };
  // Safari doesn't send a trackpad pinch as ctrl+wheel like other browsers: it sends its own
  // gesture events, with the scale so far. Feed each change into the same pinch step.
  const pinchRef = useRef(pinchBy);
  pinchRef.current = pinchBy;
  useEffect(() => {
    const el = box.current!;
    let last = 1;
    const start = (e: Event) => { e.preventDefault(); last = 1; };
    const change = (e: Event) => {
      e.preventDefault();
      const ge = e as Event & { scale: number; clientX: number; clientY: number };
      if (!ge.scale || !last) return;
      const r = el.getBoundingClientRect();
      const dy = -Math.log(ge.scale / last);
      last = ge.scale;
      pinchRef.current(Math.max(-0.6, Math.min(0.6, dy)), ge.clientX - r.left, ge.clientY - r.top);
    };
    el.addEventListener('gesturestart', start);
    el.addEventListener('gesturechange', change);
    el.addEventListener('gestureend', start);
    return () => { el.removeEventListener('gesturestart', start); el.removeEventListener('gesturechange', change); el.removeEventListener('gestureend', start); };
  }, []);
  const nodes =[...view.nodes].sort((a, b) => Number(b.frame) - Number(a.frame));
  const lines = useMemo(() => routeEdges(view), [view]);
  const related = (e: ViewEdge) => sel && (sel.type === 'edge' ? sel.id === e.id : e.from === sel.id || e.to === sel.id);
  const labelPositions = useMemo(() => {
    const pinRects = insights.flatMap((item) => {
      const n = item.target.type === 'node' ? view.nodes.find((node) => node.id === item.target.id) : undefined;
      const line = item.target.type === 'edge' ? lines.get(item.target.id) : undefined;
      if (!n && !line) return [];
      const x = n ? c.x + (n.x + n.w) * c.s : c.x + line!.mid.x * c.s;
      const y = n ? c.y + n.y * c.s : c.y + line!.mid.y * c.s;
      return [{ x: x - 17, y: y - 17, w: 34, h: 34 }];
    });
    return positionEdgeLabels(view, lines, c, size, pinRects);
  }, [view, lines, c, size, insights]);

  return (
    <div className={`canvas ${panEnabled ? 'can-pan' : 'fixed-pan'}`} ref={box} onWheel={onWheel}
      onPointerDown={(e) => { if (!panEnabled || e.button !== 0 || (e.target as Element).closest('.node,.elabel,.pill,.hit,.insight-pin')) return; drag.current = { x: e.clientX, y: e.clientY, cx: c.x, cy: c.y, moved: false }; (e.target as HTMLElement).setPointerCapture?.(e.pointerId); }}
      onPointerMove={(e) => { if (!panEnabled) return; const d = drag.current; if (!d) return; if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true; jump({ ...c, x: d.cx + e.clientX - d.x, y: d.cy + e.clientY - d.y }); }}
      onPointerUp={() => { drag.current = null; }} aria-label={`Architecture diagram: ${view.title}. Use Tab to explore boxes and arrows; Enter to select, then Enter again to drill into a box.`}>
      <div className="world" style={{ transform: `translate(${c.x}px, ${c.y}px) scale(${c.s})` }}>
        <svg className="edges" width={view.bounds.x + view.bounds.w + 50} height={view.bounds.y + view.bounds.h + 50}>
          <defs>
            {['n', 'p', 'h'].map((k) => (
              <marker key={k} id={`arrow-${k}`} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse">
                <path d="M0,0 L10,5 L0,10 z" className={`head ${k}`} />
              </marker>
            ))}
          </defs>
          {view.edges.map((e) => {
            const hl = related(e);
            const m = e.status === 'proposed' ? 'p' : hl ? 'h' : 'n';
            return (
              <g key={e.id} className={`edge ${e.status ?? ''} ${e.kind === 'external' ? 'ext' : ''} ${hl ? 'hl' : ''} ${sel && !hl ? 'dim' : ''}`}>
                <path d={lines.get(e.id)?.d ?? pathOf(e.points)} markerEnd={`url(#arrow-${m})`} />
                <path d={lines.get(e.id)?.d ?? pathOf(e.points)} className="hit" style={{ strokeWidth: Math.max(18, 14 / c.s) }}
                  role="button" tabIndex={0} aria-label={`Connection from ${view.nodes.find((n) => n.id === e.from)?.name ?? e.from} to ${view.nodes.find((n) => n.id === e.to)?.name ?? e.to}: ${e.label}`}
                  onClick={(ev) => { ev.stopPropagation(); setSel({ type: 'edge', id: e.id }); }}
                  onKeyDown={(ev) => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); setSel({ type: 'edge', id: e.id }); } }}
                  onMouseEnter={(ev) => hovering(ev, e.label, edgeDescription(e))} onMouseLeave={() => setHover(null)}
                  onFocus={(ev) => hovering(ev, e.label, edgeDescription(e))} onBlur={() => setHover(null)} />
              </g>
            );
          })}
        </svg>
        {nodes.map((n) => (
          <div key={n.id}
            className={`node k-${n.kind} ${n.frame ? 'frame' : ''} ${n.stub ? 'stub' : ''} ${n.status ? `st-${n.status}` : ''} ${sel?.id === n.id ? 'sel' : ''} ${n.zoomTo || n.kind === 'component' ? 'drill' : ''} ${gauge?.id === n.id ? 'opening' : ''}`}
            style={{ left: n.x, top: n.y, width: n.w, height: n.h, ...(gauge?.id === n.id ? { '--p': gauge.p } as React.CSSProperties : {}) }}
            role="button" tabIndex={n.frame ? -1 : 0} aria-pressed={sel?.type === 'node' && sel.id === n.id}
            aria-label={`${n.name}, ${KIND_LABEL[n.kind]}. ${n.description || 'No description.'}${n.status ? `, ${n.status}` : ''}`}
            onClick={(e) => { e.stopPropagation(); setSel({ type: 'node', id: n.id }); }}
            onDoubleClick={(e) => { e.stopPropagation(); openAt(n); }}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); if (sel?.id === n.id && canDrill(n)) openAt(n); else setSel({ type: 'node', id: n.id }); } else if (e.key === ' ') { e.preventDefault(); setSel({ type: 'node', id: n.id }); } }}
            onMouseEnter={(e) => hovering(e, n.name, n.description || `${KIND_LABEL[n.kind]}${n.technology ? ` · ${n.technology}` : ''}`)}
            onMouseMove={(e) => hovering(e, n.name, n.description || `${KIND_LABEL[n.kind]}${n.technology ? ` · ${n.technology}` : ''}`)}
            onMouseLeave={() => setHover(null)}
            onFocus={(e) => hovering(e, n.name, n.description || KIND_LABEL[n.kind])}
            onBlur={() => setHover(null)}>
            {n.status && <span className={`badge ${n.status}`}>{n.status === 'proposed' ? '+ new' : n.status === 'changed' ? 'will change' : 'will be removed'}</span>}
            {n.frame ? (
              <div className="frame-label">{n.name} <small>[{KIND_LABEL[n.kind]}{n.technology ? `: ${n.technology}` : ''}]</small></div>
            ) : (
              <>
                <div className="name">{n.name}</div>
                <div className="meta">[{metaOf(n)}]</div>
                {n.description && <div className="desc">{n.description}</div>}
              </>
            )}
          </div>
        ))}

      </div>
      {/* Relationship text appears only at legible zoom. Placement rejects collisions with nodes,
          viewport edges and other labels. The full relationship is always accessible by selecting its arrow. */}
      {view.edges.map((e) => {
        const at = labelPositions.get(e.id);
        if (!at) return null;
        return <button key={e.id} type="button" className={`elabel ${e.status ?? ''} ${sel && !related(e) ? 'dim' : ''}`}
          style={{ left: at.x, top: at.y }} title={e.label}
          aria-label={`Inspect connection: ${e.label}`} onClick={() => setSel({ type: 'edge', id: e.id })}
          onMouseEnter={(ev) => hovering(ev, e.label, edgeDescription(e))} onMouseMove={(ev) => hovering(ev, e.label, edgeDescription(e))}
          onMouseLeave={() => setHover(null)} onFocus={(ev) => hovering(ev, e.label, edgeDescription(e))} onBlur={() => setHover(null)}>
          {short(e.label, 23)}
        </button>;
      })}
      {/* Claude's saved insights are numbered anchors on the relevant node or connection. */}
      {insights.map((item, index) => {
        const n = view.nodes.find((x) => item.target.type === 'node' && x.id === item.target.id);
        const line = item.target.type === 'edge' ? lines.get(item.target.id) : null;
        if (!n && !line) return null;
        const x = n ? c.x + (n.x + n.w) * c.s : c.x + line!.mid.x * c.s;
        const y = n ? c.y + n.y * c.s : c.y + line!.mid.y * c.s;
        return <button key={item.id} className="insight-pin" style={{ left: x, top: y }} onClick={() => onInsightClick(item)}
          title={`${item.title}: ${item.detail}`} aria-label={`Architecture suggestion ${index + 1}: ${item.title}`}>{index + 1}</button>;
      })}
      {gauge && <div className="hint" style={{ opacity: 0.5 + gauge.p / 2 }}>{gauge.label}</div>}
      {hover && <div className="hover-description" role="tooltip" style={{ left: hover.x, top: hover.y }}><strong>{hover.title}</strong><span>{hover.detail}</span></div>}
    </div>
  );
}

/** zooming into a box starts opening it once it covers this share of the map's width or height */
const DRILL_FILL = 0.85;
/** zooming out below this share of the fitted size starts going up a level */
const UP_FIT = 0.45;
/** how much more zooming (past those points) it takes to actually change level */
const PUSH_NEEDED = 0.55;
const MAX_ZOOM = 4;
/** zoom in at least this far past the fitted size before a box can start opening */
const MIN_ZOOM_IN = 1.6;
/** boxes a pinch can open: ones with a level below, and components with code (not proposed ones) */
const canDrill = (n: ViewNode) => !!n.zoomTo || (n.kind === 'component' && n.code > 0 && n.status !== 'proposed');

const short = (t: string, max: number) => (t.length > max ? t.slice(0, max - 1).trimEnd() + '…' : t);

/** Where the line from `from` toward `to` leaves box `n`. */
function exitPoint(n: ViewNode, from: { x: number; y: number }, to: { x: number; y: number }) {
  const dx = to.x - from.x, dy = to.y - from.y;
  const tx = dx ? Math.abs((dx > 0 ? n.x + n.w - from.x : from.x - n.x) / dx) : Infinity;
  const ty = dy ? Math.abs((dy > 0 ? n.y + n.h - from.y : from.y - n.y) / dy) : Infinity;
  const k = Math.min(tx, ty, 1);
  return { x: from.x + dx * k, y: from.y + dy * k };
}

function pathOf(p: [number, number][]): string {
  if (!p.length) return '';
  if ((p.length - 1) % 3 === 0) {
    let d = `M${p[0][0]},${p[0][1]}`;
    for (let i = 1; i < p.length; i += 3) d += ` C${p[i][0]},${p[i][1]} ${p[i + 1][0]},${p[i + 1][1]} ${p[i + 2][0]},${p[i + 2][1]}`;
    return d;
  }
  return 'M' + p.map(([x, y]) => `${x},${y}`).join(' L');
}

function edgeDescription(e: ViewEdge): string {
  const detail = e.relations.map((r) => r.description).filter(Boolean).slice(0, 3).join(' · ');
  return [detail || `${e.relations.length} relationship${e.relations.length === 1 ? '' : 's'}`, e.technology].filter(Boolean).join(' · ');
}

function metaOf(n: ViewNode): string {
  if (n.kind === 'container') return `Container${n.containerType ? ` · ${n.containerType}` : ''}${n.technology ? `: ${n.technology}` : ''}`;
  return `${KIND_LABEL[n.kind]}${n.technology ? `: ${n.technology}` : ''}`;
}

// ---------------------------------------------------------------- side panel

interface ChatMsg { who: 'you' | 'claude'; text: string; error?: string; note?: string }

/** Render only map references pointing to real IDs. Other text remains plain: no HTML injection. */
const inlineMd = (t: string) => t.split(/(\*\*[^*\n]+\*\*|`[^`\n]+`)/).map((p, i) =>
  p.startsWith('**') && p.endsWith('**') && p.length > 4 ? <b key={i}>{p.slice(2, -2)}</b> : p.startsWith('`') && p.endsWith('`') && p.length > 2 ? <code key={i}>{p.slice(1, -1)}</code> : p);

function linkedMessage(text: string, model: Model, views: ComputedView[], select: (target: Sel) => void) {
  const re = /\[\[(node|edge):([^|\]\n]{1,150})\|([^\]\n]{1,100})\]\]/g;
  const validEdges = new Set(views.flatMap((v) => v.edges.map((e) => e.id)));
  const out: React.ReactNode[] = [];
  let index = 0; let found: RegExpExecArray | null;
  while ((found = re.exec(text))) {
    out.push(<span key={`txt-${index}`}>{inlineMd(text.slice(index, found.index))}</span>);
    const [, type, id, label] = found;
    if ((type === 'node' && findAny(model, id)) || (type === 'edge' && validEdges.has(id)))
      out.push(<button key={`link-${found.index}`} className="map-chat-link" onClick={() => select({ type: type as 'node' | 'edge', id })} title={`Locate ${label} on architecture map`}>↗ {label}</button>);
    else out.push(<span key={`bad-${found.index}`}>{label}</span>);
    index = re.lastIndex;
  }
  out.push(<span key="tail">{inlineMd(text.slice(index))}</span>);
  return out;
}

/** Chat scroll state lives in Panel, so selecting a map block or visiting another tab
 * never discards the reader's position.  Only follow new messages when already at
 * the end of the conversation; manual scrolling or question jumps opt out. */
type ConversationScroll = { top: number; followLatest: boolean; initialized: boolean };

function ChatLog({ msgs, busy, clear, model, views, select, scrollState }: {
  msgs: ChatMsg[]; busy: boolean; clear: () => void; model: Model; views: ComputedView[];
  select: (target: Sel) => void; scrollState: React.MutableRefObject<ConversationScroll>;
}) {
  const scrollBox = useRef<HTMLDivElement>(null);
  const [questionsOpen, setQuestionsOpen] = useState(false);
  const questions = msgs.map((msg, i) => msg.who === 'you' ? { text: msg.text, messageIndex: i } : null)
    .filter((value): value is { text: string; messageIndex: number } => Boolean(value));

  const rememberScroll = () => {
    const box = scrollBox.current;
    if (!box) return;
    scrollState.current.top = box.scrollTop;
    scrollState.current.followLatest = box.scrollHeight - box.clientHeight - box.scrollTop <= 40;
    scrollState.current.initialized = true;
  };

  // Restore the previous position when this tab is reopened. Never jump back to
  // the latest response simply because the user selected a different map block.
  useLayoutEffect(() => {
    const box = scrollBox.current;
    if (!box) return;
    const state = scrollState.current;
    box.scrollTop = state.initialized && !state.followLatest ? state.top : box.scrollHeight;
    state.initialized = true;
  }, []);

  // Follow a streamed response only while the reader was near the bottom.
  useLayoutEffect(() => {
    const box = scrollBox.current;
    if (box && scrollState.current.followLatest) {
      box.scrollTop = box.scrollHeight;
      scrollState.current.top = box.scrollTop;
    }
  }, [msgs, busy]);

  const jumpToQuestion = (index: number) => {
    const box = scrollBox.current;
    const message = box?.querySelector<HTMLElement>(`[data-chat-message="${index}"]`);
    if (box && message) {
      const top = message.getBoundingClientRect().top - box.getBoundingClientRect().top + box.scrollTop - 10;
      box.scrollTop = Math.max(0, top);
      scrollState.current.top = box.scrollTop;
      scrollState.current.followLatest = false;
      scrollState.current.initialized = true;
    }
    setQuestionsOpen(false);
  };

  return (
    <div className="conversation" role="region" aria-label="Claude conversation">
      <div className="conversation-heading">
        <div><strong>Claude chat</strong><span>Answers can point to blocks on your map.</span></div>
        {msgs.length > 0 && !busy && <button className="link" onClick={() => { clear(); scrollState.current = { top: 0, followLatest: true, initialized: false }; setQuestionsOpen(false); }}>Clear</button>}
      </div>
      {questionsOpen && <nav className="question-index" aria-label="Jump to a previous question">
        <div className="question-index-heading"><strong>Questions you've asked</strong><button type="button" className="link" onClick={() => setQuestionsOpen(false)}>Close</button></div>
        <div className="question-index-list">
          {questions.map((item, i) => <button key={item.messageIndex} type="button" onClick={() => jumpToQuestion(item.messageIndex)}
            title={`Jump to question ${i + 1}`}><span className="question-index-number">{i + 1}</span><span>{item.text}</span></button>)}
        </div>
      </nav>}
      <div className="conversation-body">
        <div className="chatlog" ref={scrollBox} onScroll={rememberScroll} role="log" aria-label="Conversation messages" aria-relevant="additions text">
          {msgs.length === 0 && <div className="chat-empty">
            <strong>Explore your architecture together</strong>
            <p>Ask what to improve, why a connection exists, or how a feature works. Claude can link its answer to the diagram.</p>
          </div>}
          {msgs.map((m, i) => (
            <div key={i} data-chat-message={i} className={`msg ${m.who}`}>
              {m.text ? linkedMessage(m.text, model, views, select) : busy && i === msgs.length - 1
                ? <span className="chat-thinking" role="status"><span className="chat-thinking-dot" aria-hidden="true" />Claude is analyzing the project…</span> : null}
              {m.note && <details className="note"><summary>Agent activity</summary>{m.note}</details>}
              {m.error && <div className="err" role="alert">{m.error}</div>}
            </div>
          ))}
        </div>
        {questions.length > 0 && <div className="question-rail" aria-label="Question navigation">
          <button className="question-rail-toggle" type="button" aria-expanded={questionsOpen} aria-label="Show all previous questions"
            title="Show all previous questions" onClick={() => setQuestionsOpen((open) => !open)}>⋯</button>
          <div className="question-rail-dots">
            {questions.map((item, i) => <button key={item.messageIndex} type="button" className="question-dot"
              aria-label={`Show question ${i + 1}: ${item.text.slice(0, 80)}`} title={`Question ${i + 1}: ${item.text.slice(0, 100)}`}
              aria-expanded={questionsOpen} onClick={() => setQuestionsOpen(true)}><span /></button>)}
          </div>
        </div>}
      </div>
    </div>
  );
}

type PanelTab = 'inspect' | 'chat' | 'review' | 'key';

function Panel({ size, model, view, views, sel, code, ask, chat, openCode, select, insights, showInsight, activeInsight, clearInsight }: {
  size: number | null; model: Model; view: ComputedView; views: ComputedView[]; sel: Sel; code: CodeOpen | null;
  ask: ((t: string) => Promise<void>) | null;
  chat: { msgs: ChatMsg[]; busy: boolean; clear: () => void } | null;
  openCode: (id: string, ref?: number) => void; select: (target: Sel) => void;
  insights: MapInsight[]; showInsight: (i: MapInsight) => void;
  activeInsight: MapInsight | undefined; clearInsight: () => void;
}) {
  const [tab, setTab] = useState<PanelTab>('inspect');
  const [q, setQ] = useState('');
  const [sendState, setSendState] = useState('');
  const inFlight = useRef(false);
  const chatScrollState = useRef<ConversationScroll>({ top: 0, followLatest: true, initialized: false });
  const tabList = useRef<HTMLDivElement>(null);
  const node = sel?.type === 'node' ? view.nodes.find((n) => n.id === sel.id) : undefined;
  const edge = sel?.type === 'edge' ? view.edges.find((e) => e.id === sel.id) : undefined;
  const focusId = node?.id ?? code?.component ?? null;
  const subject = focusId ? contextLine(model, focusId) : edge ? `[VibeBlocks] The arrow ${nameOf(model, edge.from)} → ${nameOf(model, edge.to)} ("${edge.label}").` : `[VibeBlocks] About the ${view.title} diagram of ${model.system.name}.`;
  const tabs: { id: PanelTab; name: string; count?: number }[] = [
    { id: 'inspect', name: 'Details' },
    ...(ask ? [{ id: 'chat' as const, name: 'Chat' }] : []),
    { id: 'review', name: 'Review', count: insights.length },
    { id: 'key', name: 'Key' },
  ];

  // The person chooses the workspace tab. Selecting a block, following a chat
  // hyperlink or focusing an insight never silently replaces Chat with Details.

  const send = async (text: string) => {
    const t = text.trim();
    if (!t || !ask || chat?.busy || inFlight.current) return;
    inFlight.current = true;
    setTab('chat');
    setQ(''); // Clear immediately: the user message is already shown in the conversation.
    setSendState('');
    try {
      await ask(`${subject} ${t}`);
      // Browser responses stream into ChatLog; don't leave a redundant "Sending..." line.
      if (!chat) setSendState('Sent to Claude Code chat. Continue the conversation there.');
    } catch (e) {
      // The browser chat already displays its error in the assistant reply.
      // Only external agent surfaces need an inline retry status and restored draft.
      if (!chat) { setQ(t); setSendState(`Could not send: ${(e as Error).message}`); }
    } finally { inFlight.current = false; }
  };

  return (
    <aside className="panel workspace-panel" style={size ? ({ '--panel-size': `${size}px` } as React.CSSProperties) : undefined} aria-label="Architecture workspace">
      <div className="workspace-tabs" ref={tabList} role="tablist" aria-label="Architecture panel sections" onKeyDown={(e) => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
        e.preventDefault();
        const current = tabs.findIndex((item) => item.id === tab);
        const next = e.key === 'Home' ? 0 : e.key === 'End' ? tabs.length - 1
          : (current + (e.key === 'ArrowLeft' ? -1 : 1) + tabs.length) % tabs.length;
        setTab(tabs[next].id);
        tabList.current?.querySelector<HTMLButtonElement>(`#vb-tab-${tabs[next].id}`)?.focus();
      }}>
        {tabs.map((item) => <button key={item.id} id={`vb-tab-${item.id}`} type="button" role="tab"
          aria-selected={tab === item.id} aria-controls="vb-workspace-content" tabIndex={tab === item.id ? 0 : -1} className={`workspace-tab ${tab === item.id ? 'active' : ''}`}
          onClick={() => setTab(item.id)}>
          {item.name}{item.count !== undefined && item.count > 0 && <span className="tab-count" aria-label={`${item.count} suggestions`}>{item.count}</span>}
        </button>)}
      </div>
      <div className={`workspace-content workspace-${tab}`} id="vb-workspace-content" role="tabpanel" aria-labelledby={`vb-tab-${tab}`}>
        {tab === 'inspect' && (node ? <NodeDetails model={model} n={node} openCode={openCode} select={select} />
          : edge ? <EdgeDetails model={model} e={edge} select={select} openCode={openCode} />
          : code ? <NodeDetails model={model} n={{ id: code.component } as ViewNode} openCode={openCode} select={select} />
          : <Overview model={model} view={view} />)}
        {tab === 'review' && <div className="review-panel">
          <div className="workspace-section-title"><h2>Architecture review</h2><p>Claude's suggestions are linked to places on the map.</p></div>
          {activeInsight && <section className="review-selected" aria-label="Selected suggestion">
            <div className="review-selected-top"><span>Selected on map</span><button className="link" onClick={clearInsight}>Dismiss</button></div>
            <strong>{activeInsight.title}</strong><p>{activeInsight.detail}</p>
          </section>}
          {insights.length ? <ul className="review-list" aria-label="Architecture suggestions">
            {insights.map((insight, i) => <li key={insight.id}><button className={`review-card ${activeInsight?.id === insight.id ? 'active' : ''}`}
              onClick={() => showInsight(insight)} title={`Focus the map on ${insight.target.id}`}>
              <span className="review-number">{i + 1}</span><span className="review-card-copy"><strong>{insight.title}</strong><small>{insight.detail}</small></span><span aria-hidden="true">↗</span>
            </button></li>)}
          </ul> : <div className="workspace-empty"><strong>No map suggestions yet</strong><p>Ask Claude what to improve in Chat. When it adds grounded suggestions, they will appear here and on the diagram.</p>
            {ask && <button className="btn" onClick={() => setTab('chat')}>Go to Chat</button>}</div>}
        </div>}
        {tab === 'key' && <DiagramKey model={model} />}
        {tab === 'chat' && ask && <>
          {chat ? <ChatLog {...chat} model={model} views={views} select={select} scrollState={chatScrollState} /> : <div className="chat-external"><strong>Chat with your coding agent</strong><p>Messages from here are sent to Claude Code. Read the reply in the agent conversation. Map-linked review notes appear under Review.</p></div>}
          <div className="chat-composer">
            {(node || edge || code) && <div className="composer-context" role="status">
              <span>Next question about</span>
              <strong>{node?.name ?? (edge ? `${nameOf(model, edge.from)} → ${nameOf(model, edge.to)}` : code ? nameOf(model, code.component) : '')}</strong>
            </div>}
            <div className="composer-presets" aria-label="Suggested questions">
              {(node || code) && <button type="button" className="prompt-chip" disabled={chat?.busy} onClick={() => void send('Why is this here, and how does it affect the rest of the system? Link the related architecture blocks in your response.')}>Why is this here?</button>}
              {(node || code) && <button type="button" className="prompt-chip" disabled={chat?.busy} onClick={() => void send('Explain how it works, step by step. Point to related architecture blocks using real IDs.')}>Explain</button>}
              {edge && <button type="button" className="prompt-chip" disabled={chat?.busy} onClick={() => void send('What exactly travels over this, and where in the code? Link related blocks using actual IDs.')}>What travels here?</button>}
              {!node && !edge && !code && <button type="button" className="prompt-chip" disabled={chat?.busy} onClick={() => void send('Explain this repo at this level and link the diagram locations you refer to.')}>Explain this repo</button>}
            </div>
            <label className="composer-label" htmlFor="vb-message">Ask Claude</label>
            <div className="composer-input-row">
              <textarea id="vb-message" value={q} onChange={(e) => setQ(e.target.value)} rows={3}
                placeholder={node ? `Ask about ${node.name}…` : 'Ask about your code or architecture…'}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && q.trim()) { e.preventDefault(); void send(q); } }} />
              <button className="composer-send" type="button" disabled={!q.trim() || chat?.busy} onClick={() => void send(q)} aria-label="Send message">Send <span aria-hidden="true">↗</span></button>
            </div>
            {sendState && <p className="composer-status" role="status" aria-live="polite">{sendState}</p>}
            <div className="composer-hint">Enter to send · Shift + Enter for a new line</div>
          </div>
        </>}
      </div>
    </aside>
  );
}

function NodeDetails({ model, n, openCode, select }: { model: Model; n: ViewNode; openCode: (id: string, ref?: number) => void; select: (target: Sel) => void }) {
  const found = findAny(model, n.id);
  if (!found) return null;
  const el: any = found.el;
  const ids = new Set([n.id, ...(found.kind === 'container' ? el.components.map((k: Component) => k.id) : []), ...(found.kind === 'system' ? model.containers.flatMap((c) => [c.id, ...c.components.map((k) => k.id)]) : [])]);
  const out = model.relationships.filter((r) => ids.has(r.from) && !ids.has(r.to));
  const inn = model.relationships.filter((r) => ids.has(r.to) && !ids.has(r.from));
  return (
    <div className="details">
      <div className="kind">{KIND_LABEL[found.kind]}{el.type ? ` · ${el.type}` : ''}{el.technology ? ` · ${el.technology}` : ''}</div>
      <h2>{el.name}</h2>
      {n.status && <div className={`badge inline ${n.status}`}>{n.status === 'proposed' ? 'proposed, not built yet' : n.status === 'changed' ? 'changes in the proposal' : 'removed by the proposal'}</div>}
      <p>{el.description || <span className="muted">No description.</span>}</p>
      {found.kind === 'component' && (
        <>
          <h4>Code</h4>
          {n.status === 'proposed' ? <div><p className="muted">Planned code; not created yet. These are proposed file references, not links to existing source.</p>{el.code.map((r: any, i: number) => <div className="mono muted" key={i}>{r.file}{r.symbol ? ` · ${r.symbol}` : ''}</div>)}</div> : el.code.length ? el.code.map((r: any, i: number) => <div key={i}><button className="link mono file-reference" onClick={() => openCode(n.id, i)}>{r.file}{r.symbol ? ` · ${r.symbol}` : ''}</button></div>) : <p className="muted">No code references have been linked yet.</p>}
        </>
      )}
      {found.kind === 'container' && el.components.length > 0 && <><h4>Components</h4><ul>{el.components.map((k: Component) => <li key={k.id}><button className="link" onClick={() => select({ type: 'node', id: k.id })}>{k.name}</button></li>)}</ul></>}
      {(out.length > 0 || inn.length > 0) && <h4>Arrows</h4>}
      {out.map((r, i) => <RelLine key={'o' + i} model={model} r={r} dir="out" select={select} openCode={openCode} />)}
      {inn.map((r, i) => <RelLine key={'i' + i} model={model} r={r} dir="in" select={select} openCode={openCode} />)}
    </div>
  );
}

function EdgeDetails({ model, e, select, openCode }: { model: Model; e: ViewEdge; select: (target: Sel) => void; openCode: (id: string, ref?: number) => void }) {
  return (
    <div className="details">
      <div className="kind">Arrow{e.kind ? ` · ${e.kind}` : ''}{e.relations.length > 1 ? ` · ${e.relations.length} relationships` : ''}</div>
      <h2>{e.label}</h2>
      <p><button className="link" onClick={() => select({ type: 'node', id: e.from })}>{nameOf(model, e.from)}</button> → <button className="link" onClick={() => select({ type: 'node', id: e.to })}>{nameOf(model, e.to)}</button></p>
      <h4>What it stands for</h4>
      {e.relations.map((r, i) => <RelLine key={i} model={model} r={r} dir="out" full select={select} openCode={openCode} />)}
    </div>
  );
}

function RelLine({ model, r, dir, full, select, openCode }: { model: Model; r: Relationship; dir: 'in' | 'out'; full?: boolean; select: (target: Sel) => void; openCode: (id: string, ref?: number) => void }) {
  const link = (id: string) => <button className="link rel-link" onClick={() => select({ type: 'node', id })}>{nameOf(model, id)}</button>;
  return (
    <div className="rel">
      <span className="rel-kind" title="Connection type">{r.kind}</span>
      {full ? <>{link(r.from)} → {link(r.to)}: </> : dir === 'out' ? <>→ {link(r.to)}: </> : <>← {link(r.from)}: </>}
      {r.description}{r.technology && <span className="muted"> [{r.technology}]</span>}
      {full && r.evidence?.length ? <details><summary>Related source references</summary><div className="mono muted">{r.evidence.map((x, i) => {
        const owner = model.containers.flatMap((c) => c.components).map((c) => ({ c, i: c.code.findIndex((ref) => ref.file === x.file && ref.symbol === x.symbol) })).find((match) => match.i >= 0);
        return <div key={i}>{owner ? <button className="link file-reference" onClick={() => openCode(owner.c.id, owner.i)}>{x.file}{x.symbol ? ` · ${x.symbol}` : ''}</button> : <span title="No component links to this reference yet">{x.file}{x.symbol ? ` · ${x.symbol}` : ''} (unlinked reference)</span>}</div>;
      })}</div></details> : null}
    </div>
  );
}

function Overview({ model, view }: { model: Model; view: ComputedView }) {
  return <div className="details overview-details">
    <div className="kind">{view.level === 'context' ? 'System context' : view.level === 'containers' ? 'Containers' : 'Components'}</div>
    <h2>{model.system.name}</h2>
    <p>{model.system.description}</p>
    <h4>Explore this diagram</h4>
    <p>Click a block or relationship to highlight it without changing workspace tabs. Open Details when you want a closer explanation, or ask Claude about the selected element in Chat. Review has map-linked suggestions, and Key explains diagram conventions.</p>
    <p className="muted">This map was generated with AI assistance. Verify connections and source references before relying on them.</p>
  </div>;
}

function DiagramKey({ model }: { model: Model }) {
  return <div className="details diagram-key">
    <h2>Diagram key</h2>
    <p>Line and border styles have specific meanings. Relationship types are labeled in text, not just colors.</p>
    <h4>Architecture blocks</h4>
    <ul className="legend">
      <li><span className="lg box" /> Part of {model.system.name}</li>
      <li><span className="lg box ext" /> External system</li>
      <li><span className="lg box prop" /> Proposed addition</li>
      <li><span className="lg box changed" /> Proposed modification</li>
      <li><span className="lg box removed" /> Proposed removal</li>
      <li><span className="lg line" /> Relationship between blocks</li>
    </ul>
    <h4>Relationship types</h4>
    <dl className="key-glossary">
      <dt>Request</dt><dd>A component asks another to perform an operation.</dd>
      <dt>Event</dt><dd>A component signals that something happened.</dd>
      <dt>Data</dt><dd>Information is stored or exchanged.</dd>
      <dt>Command / Use</dt><dd>One component invokes or depends on another.</dd>
      <dt>Internal / External</dt><dd>Whether a connection crosses the system boundary.</dd>
    </dl>
    <p className="muted">Select any arrow to see its full description and linked source references.</p>
  </div>;
}

// ---------------------------------------------------------------- code level

type CodeText = { text: string; start?: number; end?: number; error?: string };
const codeCache = new Map<string, CodeText>();
const codeKey = (file: string, symbol?: string) => `${file}#${symbol ?? ''}`;

function CodeView({ host, model, comp, open, setOpen }: { host: Host; model: Model; comp: { component: Component; container: string }; open: CodeOpen; setOpen: (c: CodeOpen) => void }) {
  const ref = comp.component.code[open.ref];
  const [src, setSrc] = useState<CodeText | null>(() => codeCache.get(codeKey(ref.file, ref.symbol)) ?? null);
  const first = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // Ignore slow responses for a previous tab: the source must match the selected file.
    let active = true;
    const key = codeKey(ref.file, ref.symbol);
    setSrc(codeCache.get(key) ?? null);
    host.call<CodeText>('read_code', { file: ref.file, symbol: ref.symbol }).then(
      (x) => { codeCache.set(key, x); if (active) setSrc(x); },
      (e) => { if (active) setSrc({ text: '', error: String(e.message ?? e) }); });
    return () => { active = false; };
  }, [host, ref.file, ref.symbol]);
  // only when the code itself changes: a quiet refresh with the same text keeps your scroll position
  useEffect(() => { first.current?.scrollIntoView({ block: 'center' }); }, [src?.text, src?.start]);
  const siblings = model.containers.find((c) => c.id === comp.container)?.components ?? [];
  return (
    <div className="codelevel">
      <div className="mini">
        <div className="minititle">Diagram</div>
        {siblings.map((k) => (
          <button key={k.id} className={`minibox ${k.id === comp.component.id ? 'on' : ''}`} disabled={!k.code.length} onClick={() => setOpen({ component: k.id, ref: 0 })}>
            <b>{k.name}</b>{k.id === comp.component.id && <small>{ref.file} · selected</small>}
          </button>
        ))}
      </div>
      <div className="code">
        <div className="code-heading"><strong>{comp.component.name}</strong><span className="mono muted">{ref.file}{ref.symbol ? ` · ${ref.symbol}` : ''}</span><span className="muted">Read-only source preview</span></div>
        {src && !src.error && <div className="function-summary">{explainCode(ref.symbol, src)}</div>}
        <div className="tabs">{comp.component.code.map((r, i) => (
          <button key={i} className={`tab ${i === open.ref ? 'on' : ''}`} onClick={() => setOpen({ component: comp.component.id, ref: i })}>{r.file.split('/').pop()}{r.symbol ? ` · ${r.symbol}` : ''}</button>
        ))}{host.openFile && <button className="btn sm openfile" title="Open this file in the editor" onClick={() => host.openFile!(ref.file, ref.symbol)}>Open in editor ↗</button>}</div>
        <div className="lines">
          {!src ? <div className="muted pad">Loading source…</div> : src.error ? <div className="pad"><strong>Source unavailable</strong><p>This file could not be opened. It may be missing, moved, or not included in a shared snapshot.</p><p>Ask your agent to update the component's code reference, then refresh the map.</p><details><summary>Technical detail</summary>{src.error}</details></div> : src.text.split('\n').map((l, i) => {
            const n = i + 1, hl = src.start && src.end && n >= src.start && n <= src.end;
            return <div key={i} ref={n === src.start ? first : undefined} className={`ln ${hl ? 'hl' : ''}`}><span className="no">{n}</span><span className="tx">{syntaxLine(l || ' ')}</span></div>;
          })}
        </div>
      </div>
    </div>
  );
}

/** Basic accessible syntax colors; JSX escapes source, so it is always plain text. */
function syntaxLine(line: string) {
  const tokens = line.split(/(\/\/.*$|\b(?:const|let|return|async|await|class|function|if|else|import|from|export|interface|type|new|throw|try|catch|for|while|switch|case|default)\b|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b\d+(?:\.\d+)?\b)/g);
  return tokens.map((t, i) => {
    const cls = t.startsWith('//') ? 'syntax-comment' : /^(?:"|')/.test(t) ? 'syntax-string' : /^\d/.test(t) ? 'syntax-number'
      : /^(?:const|let|return|async|await|class|function|if|else|import|from|export|interface|type|new|throw|try|catch|for|while|switch|case|default)$/.test(t) ? 'syntax-keyword' : '';
    return cls ? <span className={cls} key={i}>{t}</span> : t;
  });
}

/** Explain only behavior visible in the displayed source. Never invent source semantics. */
function explainCode(symbol: string | undefined, source: CodeText): string {
  if (!symbol) return 'This file contains the source associated with the selected component. Its functions and declarations are shown below.';
  const lines = source.text.split('\n').slice(Math.max(0, (source.start ?? 1) - 1), source.end || undefined);
  const body = lines.join('\n');
  const charge = lines.findIndex((l) => /\b(charge|capturePayment|processPayment)\s*\(/i.test(l));
  const persist = lines.findIndex((l) => /\b(save|insert|createOrder|writeFile)\s*\(/i.test(l));
  const plain = symbol.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
  if (charge >= 0 && persist >= 0 && charge !== persist) return `${symbol} handles ${plain}. In the shown code, the payment-related call comes ${charge < persist ? 'before' : 'after'} the storage-related call. Check the highlighted lines for their exact behavior.`;
  if (/\b(fetch|axios|request)\s*\(/.test(body)) return `${symbol} handles ${plain} and makes a network request. Review the displayed lines for the endpoint and response behavior.`;
  return `This section shows ${symbol} (${plain}). The highlighted lines are the part of this source file where it is defined.`;
}

// ---------------------------------------------------------------- bits

function ProposalBar({ summary, version, ask, onFeedback, verify }: { summary: string; version?: string; ask: ((t: string) => Promise<void>) | null; onFeedback: (text: string) => void; verify: () => Promise<boolean> }) {
  const [modify, setModify] = useState(false);
  const [text, setText] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');
  const submit = async (action: 'approve' | 'modify' | 'reject') => {
    if (!ask || pending || (action === 'modify' && !text.trim())) return;
    if (action === 'reject' && !window.confirm('Reject the current proposal? This discards its proposed architecture changes, not your existing source files.')) return;
    setPending(true); setMessage('Checking the current proposal…');
    const check = version ? `Verify get_model().proposal.created equals ${version} before acting; if not, do nothing and tell me this proposal is outdated.` : 'Verify this is the current proposal before acting; if not, do nothing.';
    const command = action === 'approve'
      ? `[VibeBlocks] I approve the CURRENT proposal "${summary}". ${check} Implement it, run tests, then call apply_proposal and show_map.`
      : action === 'modify'
        ? `[VibeBlocks] Modify the CURRENT proposal "${summary}": ${text.trim()}. ${check} Then update it with propose_change.`
        : `[VibeBlocks] Reject the CURRENT proposal "${summary}". ${check} Then call discard_proposal and do not edit source files.`;
    try {
      if (!(await verify())) { setMessage('This proposal has changed. Refresh the map and review the new proposal before acting.'); return; }
      setMessage(`Sending ${action} request…`);
      await ask(command);
      setMessage('Request sent. The agent must confirm completion; this is not an approval result yet.');
      onFeedback(`${action[0].toUpperCase() + action.slice(1)} request sent to the agent.`);
      if (action === 'modify') { setModify(false); setText(''); }
    } catch (e) {
      setMessage(`Could not send: ${(e as Error).message}`);
    } finally { setPending(false); }
  };
  return (
    <div className="proposal" aria-label="Current proposed changes">
      <div className="ptext"><b>Current proposal:</b> {summary} <span className="muted">· dashed outlines show proposed additions; orange indicates modifications</span></div>
      {!ask ? <div className="row muted">Review this plan in your agent chat; this viewer cannot submit changes.</div>
      : modify ? <div className="row proposal-actions">
          <input autoFocus aria-label="Requested changes to proposal" value={text} disabled={pending} onChange={(e) => setText(e.target.value)} placeholder="Describe what should change" onKeyDown={(e) => { if (e.key === 'Enter' && text.trim()) void submit('modify'); }} />
          <button className="btn dark" disabled={!text.trim() || pending} onClick={() => void submit('modify')}>Submit changes</button>
          <button className="btn sm" disabled={pending} onClick={() => setModify(false)}>Cancel</button>
        </div>
      : <div className="row proposal-actions">
          <button className="btn dark" disabled={pending} onClick={() => void submit('approve')}>Approve</button>
          <button className="btn" disabled={pending} onClick={() => setModify(true)}>Modify</button>
          <button className="btn" disabled={pending} onClick={() => void submit('reject')}>Reject</button>
        </div>}
      {message && <div className="proposal-feedback" role="status" aria-live="polite">{message}</div>}
    </div>
  );
}

function EmptyState({ errors, host, onRetry }: { errors?: any[]; host: Host; onRetry: () => void }) {
  return (
    <div className="center"><div className="card">
      {errors?.length ? (
        <><h3>The model has errors</h3><ul>{errors.filter((e, i) => errors.findIndex((x) => x.path === e.path && x.message === e.message) === i).map((e, i) => <li key={i}><code>{e.path}</code> {e.message}</li>)}</ul>
          <p>Review the file names and messages above. Fix the model, then retry loading.</p>
          {host.canAsk ? <button className="btn dark" onClick={() => void host.send('[VibeBlocks] The architecture model has errors. Call get_model and fix them with update_model.')}>Ask the agent to fix it</button>
            : <p>Use <code>/vibeblocks:map</code> in your agent chat to repair the model.</p>}
          <button className="btn" onClick={onRetry}>Retry loading</button></>
      ) : (
        <><h3>No map yet</h3><p>This project has no VibeBlocks model.</p>
          {host.canAsk ? <button className="btn dark" onClick={() => void host.send('[VibeBlocks] Map this project: call get_guide, read the code, then build the C4 model with update_model and show_map.')}>Ask the agent to map it</button>
            : <p>Run <code>/vibeblocks:map</code> in your agent chat to create it.</p>}
          <button className="btn" onClick={onRetry}>Check again</button></>
      )}
    </div></div>
  );
}

function Help({ host, close }: { host: Host; close: () => void }) {
  // **bold** and `code` only: that's all the help text uses
  const rich = (t: string) => t.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((p, i) =>
    p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : p.startsWith('`') ? <code key={i}>{p.slice(1, -1)}</code> : p);
  return (
    <div className="help">
      <header className="top">
        <div className="titles"><h1>Using VibeBlocks</h1></div>
        <div className="right"><button className="btn dark sm" onClick={close}>Close help</button></div>
      </header>
      <div className="help-body">
        {helpFor(host.kind === 'browser' ? 'browser' : 'chat').map((s) => (
          <section key={s.title}><h3>{s.title}</h3><ul>{s.lines.map((l, i) => <li key={i}>{rich(l.text)}</li>)}</ul></section>
        ))}
      </div>
    </div>
  );
}

function findComponent(m: Model, id: string) {
  for (const c of m.containers) { const k = c.components.find((x) => x.id === id); if (k) return { component: k, container: c.id }; }
  return null;
}
function findAny(m: Model, id: string): { kind: string; el: any } | null {
  if (m.system.id === id) return { kind: 'system', el: m.system };
  const p = m.people.find((x) => x.id === id); if (p) return { kind: 'person', el: p };
  const x = m.externals.find((y) => y.id === id); if (x) return { kind: 'external', el: x };
  for (const c of m.containers) {
    if (c.id === id) return { kind: 'container', el: c };
    const k = c.components.find((y) => y.id === id); if (k) return { kind: 'component', el: k };
  }
  return null;
}
function nameOf(m: Model, id: string) { return findAny(m, id)?.el.name ?? id; }
function contextLine(m: Model, id: string) {
  const f = findAny(m, id);
  if (!f) return '[VibeBlocks]';
  const c = f.kind === 'component' ? m.containers.find((x) => x.components.some((k) => k.id === id)) : null;
  const code = f.kind === 'component' && f.el.code.length ? `, code: ${f.el.code.map((r: any) => `${r.file}${r.symbol ? ` ${r.symbol}` : ''}`).join(', ')}` : '';
  return `[VibeBlocks] ${KIND_LABEL[f.kind]} "${f.el.name}" (id ${id}${c ? `, in ${c.name}` : ''}${code}).`;
}
