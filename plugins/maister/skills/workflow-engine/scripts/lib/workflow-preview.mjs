/**
 * The authored workflow preview page.
 *
 * A pure rendering of one located and resolved workflow, apart from reading the
 * HTML family's canonical assets. The page has no run and no state: it explains
 * the definition that would be frozen, including the selected overlays and
 * profile, and writes no data of its own.
 *
 * The output is one self-contained file. It uses Maister's family.css and
 * family.js directly, then adds graph-only rules under `.fam`; it loads no
 * external CSS, script, font or diagram library.
 */

import fs from 'node:fs';

import { escapeHtml } from '../../../mockup-studio/scripts/lib/render.mjs';
import { guardTerms, nodeKindIn, skipGuardAsks } from './graph.mjs';
import { labelOf, titleOf } from './display.mjs';

const ASSETS = new URL('../../../orchestrator-framework/assets/', import.meta.url);

let assets = null;

function familyAssets() {
  assets ??= {
    css: fs.readFileSync(new URL('family.css', ASSETS), 'utf8').replace(/\r\n?/g, '\n'),
    js: fs.readFileSync(new URL('family.js', ASSETS), 'utf8').replace(/\r\n?/g, '\n'),
  };
  return assets;
}

/**
 * Draw the page as stable bytes. `located` is the successful `locate --name`
 * result, `resolved` the successful resolver result, and `display` the merged
 * display block for the same sources and profile.
 */
export function renderWorkflowPreview({ located, resolved, display, warnings = [] }) {
  const { css, js } = familyAssets();
  const nodes = Array.isArray(resolved?.nodes) ? resolved.nodes : [];
  const layers = layersOf(nodes);
  const counts = {
    nodes: nodes.length,
    gates: nodes.filter(node => node.type === 'gate').length,
    guarded: nodes.filter(node => typeof node.when === 'string').length,
  };
  const edges = nodes.flatMap(node => [
    ...needsOf(node).map(need => ({ kind: 'needs', from: need, to: node.id })),
    ...revisionEdgesOf(node),
  ]);
  const pages = pagesOf(located?.html_companions, nodes, display);
  const leafWarnings = warnings.filter(warning => /^(?:added-)?node-no-dependents:/.test(messageOf(warning)));
  const otherWarnings = warnings.filter(warning => !leafWarnings.includes(warning));
  const source = sourceWords(located?.from);
  const overlays = Array.isArray(located?.overlays) ? located.overlays : [];
  const profile = resolved?.profile ?? null;
  const name = resolved?.name ?? located?.name ?? 'workflow';
  const title = located?.title || titleOf(display?.titles, name);

  const nodeHtml = layers.map((layer, index) => `
    <div class="wp-layer${layer.length === 1 ? ' single' : ''}" data-layer="${index}" style="--wp-layer-columns:${layer.length}">
      ${layer.map(node => nodeCard(node, display, nodes)).join('\n')}
    </div>`).join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)} — Workflow preview</title>
<style>
/* family:styles */
${css.replace(/\n$/, '')}
/* /family:styles */
/* workflow-preview:styles */
.fam .wp-page { max-width:1440px; margin:0 auto; padding:18px 20px 36px; }
.fam .wp-head { display:flex; flex-wrap:wrap; align-items:flex-start; gap:12px 24px; }
.fam .wp-head-main { flex:1 1 420px; min-width:0; }
.fam .wp-head-main .t-title { margin-top:2px; }
.fam .wp-meta { display:flex; flex-wrap:wrap; gap:6px; margin-top:10px; }
.fam .wp-counts { display:grid; grid-template-columns:repeat(3,minmax(96px,1fr)); gap:8px; flex:0 1 360px; }
.fam .wp-count { text-align:center; }
.fam .wp-count b { display:block; font-size:20px; line-height:28px; color:var(--accent); }
.fam .wp-section { margin-top:18px; }
.fam .wp-section > .fs-hd { margin-bottom:8px; }
.fam .wp-stage { position:relative; overflow:auto; min-height:280px; padding:24px; border:1px solid var(--border); border-radius:10px; background:var(--stage); }
.fam .wp-graph { position:relative; z-index:1; min-width:720px; display:flex; flex-direction:column; gap:46px; }
.fam .wp-edges { position:absolute; inset:0; z-index:2; width:100%; height:100%; pointer-events:none; overflow:visible; }
.fam .wp-edge { fill:none; opacity:0; stroke:var(--faint); stroke-width:1.5; marker-end:url(#wp-arrow); }
.fam .wp-edge.incoming { stroke:var(--info); stroke-width:3; marker-end:url(#wp-arrow-incoming); }
.fam .wp-edge.outgoing { stroke:var(--accent); stroke-width:3; marker-end:url(#wp-arrow-outgoing); }
.fam .wp-edge[data-kind="revise"] { opacity:0; }
.fam .wp-edge.incoming,
.fam .wp-edge.outgoing { opacity:1; }
.fam .wp-edge.revision { opacity:1; stroke:var(--warn); stroke-width:4; stroke-dasharray:9 5; marker-end:url(#wp-arrow-revision); }
.fam .wp-layer { display:grid; grid-template-columns:repeat(var(--wp-layer-columns),minmax(280px,420px)); justify-content:center; gap:18px; }
.fam .wp-layer.single { grid-template-columns:minmax(280px,720px); }
.fam .wp-node { position:relative; min-width:0; padding:12px 14px; }
.fam .wp-stage.inspecting .wp-node:not(.active):not(.predecessor):not(.successor):not(.revision-target) { opacity:.38; }
.fam .wp-node.gate { border-color:var(--accent); box-shadow:0 0 0 1px var(--accent-soft),var(--shadow); }
.fam .wp-node.conditional { border-style:dashed; }
.fam .wp-node.active { border-color:var(--accent); box-shadow:0 0 0 2px var(--accent-soft),var(--shadow); }
.fam .wp-node.predecessor { border-color:var(--info); }
.fam .wp-node.successor { border-color:var(--accent); }
.fam .wp-node.revision-target { border-color:var(--warn); }
.fam .wp-node .fs-hd { align-items:flex-start; }
.fam .wp-node-title { min-width:0; flex:1 1 auto; }
.fam .wp-node-title b { display:block; overflow-wrap:anywhere; }
.fam .wp-node-title code { display:inline-block; margin-top:2px; }
.fam .wp-node-body { margin-top:9px; }
.fam .wp-node-body > * + * { margin-top:7px; }
.fam .wp-line { display:grid; grid-template-columns:76px minmax(0,1fr); gap:8px; }
.fam .wp-line.wp-choices { grid-template-columns:1fr; }
.fam .wp-line .over { font-size:10px; letter-spacing:.8px; }
.fam .wp-choice-list { min-width:0; }
.fam .wp-choice { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto auto; align-items:center; gap:8px; }
.fam .wp-choice + .wp-choice { margin-top:6px; padding-top:6px; border-top:1px solid var(--border); }
.fam .wp-arrow { color:var(--faint); }
.fam .wp-pages code { white-space:nowrap; }
.fam .wp-empty { padding:14px; text-align:center; color:var(--dim); }
.fam .wp-warning { border-left:3px solid var(--warn); }
.fam .wp-foot { margin-top:18px; padding-top:12px; border-top:1px solid var(--border); }
@media (max-width:760px) {
  .fam .wp-page { padding:14px 12px 28px; }
  .fam .wp-counts { flex-basis:100%; }
  .fam .wp-stage { padding:18px 12px; }
}
@media print {
  .fam .wp-stage { overflow:visible; }
  .fam .wp-graph { min-width:0; }
}
/* /workflow-preview:styles */
</style>
</head>
<body class="fam">
<main class="wp-page">
  <header class="card wp-head">
    <div class="wp-head-main">
      <div class="over">Resolved workflow preview</div>
      <h1 class="t-title">${escapeHtml(title)}</h1>
      <p class="t-read dim">${escapeHtml(located?.summary || `The resolved ${name} workflow before a run starts.`)}</p>
      <div class="wp-meta">
        <span class="pill acc">${escapeHtml(source)}</span>
        <span class="pill"><code>${escapeHtml(name)}</code></span>
        ${profile ? `<span class="pill info">Profile: ${escapeHtml(profile)}</span>` : '<span class="pill">Default profile</span>'}
        ${overlays.map(file => `<span class="pill">Overlay: ${escapeHtml(baseName(file))}</span>`).join('')}
      </div>
    </div>
    <div class="wp-counts" aria-label="Workflow counts">
      ${countTile(counts.nodes, 'steps')}
      ${countTile(counts.gates, 'checkpoints')}
      ${countTile(counts.guarded, 'guarded')}
    </div>
  </header>

  ${warningSection('Validation notes', otherWarnings, 'The workflow still resolves, but these findings should be reviewed before it is run.')}
  ${warningSection('Dangling leaves', leafWarnings, 'These steps are not awaited by another step and may finish as side branches.')}

  <section class="wp-section">
    <div class="fs-hd">
      <h2 class="t-sect">Resolved graph</h2>
      <span class="t-meta fs-r">Hover or focus a card to highlight dependencies and dashed revise paths. Dashed cards carry a guard.</span>
    </div>
    <div class="wp-stage">
      <svg class="wp-edges" aria-hidden="true">
        <defs>
          <marker id="wp-arrow" viewBox="0 0 10 10" markerWidth="10" markerHeight="10" refX="10" refY="5" orient="auto" markerUnits="userSpaceOnUse">
            <path d="M0,0 L10,5 L0,10 Z" fill="var(--faint)"></path>
          </marker>
          <marker id="wp-arrow-incoming" viewBox="0 0 10 10" markerWidth="10" markerHeight="10" refX="10" refY="5" orient="auto" markerUnits="userSpaceOnUse">
            <path d="M0,0 L10,5 L0,10 Z" fill="var(--info)"></path>
          </marker>
          <marker id="wp-arrow-outgoing" viewBox="0 0 10 10" markerWidth="10" markerHeight="10" refX="10" refY="5" orient="auto" markerUnits="userSpaceOnUse">
            <path d="M0,0 L10,5 L0,10 Z" fill="var(--accent)"></path>
          </marker>
          <marker id="wp-arrow-revision" viewBox="0 0 12 12" markerWidth="12" markerHeight="12" refX="12" refY="6" orient="auto" markerUnits="userSpaceOnUse">
            <path d="M0,0 L12,6 L0,12 Z" fill="var(--warn)"></path>
          </marker>
        </defs>
      </svg>
      <div class="wp-graph">
${nodeHtml}
      </div>
    </div>
  </section>

  ${pagesSection(pages)}

  <footer class="wp-foot t-meta">Generated from the resolved workflow definition. Regenerate this page; do not edit it.</footer>
</main>
<script>
// family:bar
${js.replace(/\n$/, '')}
// /family:bar
// workflow-preview:script
(function () {
  'use strict';
  MAISTER_FAMILY.bar({ title: ${json(title)}, name: 'Workflow preview', data: null });
  var edges = ${JSON.stringify(edges)};
  var stage = document.querySelector('.wp-stage');
  var graph = document.querySelector('.wp-graph');
  var svg = document.querySelector('.wp-edges');
  var ns = 'http://www.w3.org/2000/svg';
  var inspected = null;

  function draw() {
    if (!stage || !graph || !svg) return;
    var stageBox = stage.getBoundingClientRect();
    var graphBox = graph.getBoundingClientRect();
    var width = Math.max(stage.scrollWidth, graph.offsetWidth + 48);
    var height = Math.max(stage.scrollHeight, graph.offsetHeight + 48);
    svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
    svg.setAttribute('width', width);
    svg.setAttribute('height', height);
    var old = svg.querySelectorAll('.wp-edge');
    for (var i = 0; i < old.length; i++) old[i].remove();
    for (var j = 0; j < edges.length; j++) {
      var edge = edges[j];
      var from = graph.querySelector('[data-node="' + edge.from + '"]');
      var to = graph.querySelector('[data-node="' + edge.to + '"]');
      if (!from || !to) continue;
      var a = from.getBoundingClientRect();
      var b = to.getBoundingClientRect();
      var x1 = a.left - stageBox.left + stage.scrollLeft + a.width / 2;
      var y1 = a.bottom - stageBox.top + stage.scrollTop;
      var x2 = b.left - stageBox.left + stage.scrollLeft + b.width / 2;
      var y2 = b.top - stageBox.top + stage.scrollTop;
      var line = document.createElementNS(ns, 'path');
      line.setAttribute('class', 'wp-edge');
      line.setAttribute('data-kind', edge.kind);
      line.setAttribute('data-from', edge.from);
      line.setAttribute('data-to', edge.to);
      if (edge.kind === 'revise') {
        x1 = a.left - stageBox.left + stage.scrollLeft;
        y1 = a.top - stageBox.top + stage.scrollTop + a.height / 2;
        x2 = b.left - stageBox.left + stage.scrollLeft;
        y2 = b.top - stageBox.top + stage.scrollTop + b.height / 2;
        var side = Math.max(12, Math.min(x1, x2) - 32);
        line.setAttribute('d', 'M' + x1 + ',' + y1 + ' C' + side + ',' + (y1 - 32) + ' ' + side + ',' + (y2 + 32) + ' ' + x2 + ',' + y2);
      } else {
        var mid = y1 + Math.max(18, (y2 - y1) / 2);
        line.setAttribute('d', 'M' + x1 + ',' + y1 + ' C' + x1 + ',' + mid + ' ' + x2 + ',' + mid + ' ' + x2 + ',' + y2);
      }
      svg.appendChild(line);
    }
    if (inspected) inspect(inspected);
  }

  function clearInspection() {
    stage.classList.remove('inspecting');
    var marked = stage.querySelectorAll('.active, .predecessor, .successor, .revision-target, .incoming, .outgoing, .revision');
    for (var i = 0; i < marked.length; i++) {
      marked[i].classList.remove('active', 'predecessor', 'successor', 'revision-target', 'incoming', 'outgoing', 'revision');
    }
  }

  function inspect(node) {
    clearInspection();
    inspected = node;
    stage.classList.add('inspecting');
    node.classList.add('active');
    var id = node.getAttribute('data-node');
    var lines = svg.querySelectorAll('.wp-edge');
    for (var i = 0; i < lines.length; i++) {
      var from = lines[i].getAttribute('data-from');
      var to = lines[i].getAttribute('data-to');
      var kind = lines[i].getAttribute('data-kind');
      if (kind === 'revise' && from === id) {
        lines[i].classList.add('revision');
        var revisionTarget = graph.querySelector('[data-node="' + to + '"]');
        if (revisionTarget) revisionTarget.classList.add('revision-target');
        continue;
      }
      if (kind !== 'needs') continue;
      if (to === id) {
        lines[i].classList.add('incoming');
        var predecessor = graph.querySelector('[data-node="' + from + '"]');
        if (predecessor) predecessor.classList.add('predecessor');
      }
      if (from === id) {
        lines[i].classList.add('outgoing');
        var successor = graph.querySelector('[data-node="' + to + '"]');
        if (successor) successor.classList.add('successor');
      }
    }
  }

  function stopInspecting(node) {
    if (document.activeElement === node) return;
    inspected = null;
    clearInspection();
  }

  var cards = graph.querySelectorAll('.wp-node');
  for (var i = 0; i < cards.length; i++) {
    cards[i].addEventListener('mouseenter', function () { inspect(this); });
    cards[i].addEventListener('mouseleave', function () { stopInspecting(this); });
    cards[i].addEventListener('focus', function () { inspect(this); });
    cards[i].addEventListener('blur', function () { inspected = null; clearInspection(); });
  }
  draw();
  window.addEventListener('resize', draw);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
})();
// /workflow-preview:script
</script>
</body>
</html>
`;
}

function nodeCard(node, display, nodes) {
  const title = titleOf(display?.titles, node.id);
  const kinds = [];
  if (node.type === 'gate') kinds.push('gate');
  if (typeof node.when === 'string') kinds.push('conditional');
  const gateKind = node.type === 'gate' ? display?.gate_kinds?.[node.id] ?? null : null;
  const byId = new Map(nodes.map(entry => [entry.id, entry]));
  const asked = node.type === 'gate' && skipGuardAsks(node, nodeKindIn(byId));
  return `<article class="card wp-node ${kinds.join(' ')}" data-node="${escapeHtml(node.id)}" tabindex="0">
        <div class="fs-hd">
          <div class="wp-node-title">
            <b class="t-row">${escapeHtml(title)}</b>
            <code>${escapeHtml(node.id)}</code>
          </div>
          ${node.type === 'gate' ? '<span class="pill acc">Checkpoint</span>' : '<span class="pill">Step</span>'}
        </div>
        <div class="wp-node-body t-body">
          ${line('Runs', executorWords(node))}
          ${gateKind ? line('Kind', gateKind) : ''}
          ${needsOf(node).length ? line('Needs', needsOf(node).join(', '), true) : line('Needs', 'Start of workflow')}
          ${typeof node.when === 'string' ? line('Guard', guardWords(node.when, display), false, asked ? 'Asked whatever its guard reads.' : null) : ''}
          ${node.on && node.on !== 'success' ? line('Outcome', onWords(node.on)) : ''}
          ${node.type === 'gate' ? gateDetails(node, display) : ''}
        </div>
      </article>`;
}

function line(label, value, code = false, note = null) {
  return `<div class="wp-line"><span class="over">${escapeHtml(label)}</span><span>${code ? `<code>${escapeHtml(value)}</code>` : escapeHtml(value)}${note ? `<br><span class="t-meta">${escapeHtml(note)}</span>` : ''}</span></div>`;
}

function gateDetails(node, display) {
  const ask = typeof node.ask === 'string' && node.ask !== '' ? line('Asks', node.ask) : '';
  const choices = Object.entries(isMap(node.options) ? node.options : {}).map(([id, option]) => {
    const effect = effectOf(option);
    const reruns = effect === 'revise' && typeof option?.reruns === 'string' ? ` → ${option.reruns}` : '';
    return `<div class="wp-choice"><span class="pill">${escapeHtml(labelOf(display?.option_labels, node.id, id))}</span><code>${escapeHtml(id)}</code><span class="wp-arrow">→</span><span>${escapeHtml(effect + reruns)}</span></div>`;
  }).join('');
  return `${ask}${choices ? `<div class="wp-line wp-choices"><span class="over">Choices</span><div class="wp-choice-list">${choices}</div></div>` : ''}`;
}

function guardWords(when, display) {
  return guardTerms(when).map(term => term.map(operand => operandWords(operand, display)).join(' and ')).join(' or ');
}

function operandWords(operand, display) {
  const match = /^(!)?\$\{(inputs|[a-z][a-z0-9-]*)(?:\.values)?\.([a-z_]+)\}$/.exec(operand);
  if (!match) return operand;
  const [, negated, owner, key] = match;
  if (owner === 'inputs') return `input "${key}" is ${negated ? 'off' : 'on'}`;
  return `${titleOf(display?.titles, owner)} recorded "${key}" as ${negated ? 'false' : 'true'}`;
}

function onWords(value) {
  if (value === 'failure') return 'Runs only if one of its dependencies failed or stopped.';
  if (value === 'always') return 'Runs after its dependencies end, whatever their outcome.';
  return 'Runs after its dependencies complete or are skipped.';
}

function executorWords(node) {
  if (typeof node.uses !== 'string' || node.uses === '') return node.type === 'gate' ? 'Waits for an answer.' : 'Direct step.';
  if (node.uses.startsWith('direct:')) return 'Direct step.';
  if (node.uses.startsWith('skill:')) return `Skill ${node.uses.slice('skill:'.length)}.`;
  if (node.uses.startsWith('agent:')) return `Agent ${node.uses.slice('agent:'.length)}.`;
  if (node.uses.startsWith('workflow:')) return `Child workflow ${node.uses.slice('workflow:'.length)}.`;
  return node.uses;
}

function pagesOf(companions, nodes, display) {
  if (!isMap(companions)) return [];
  const byId = new Map(nodes.map(node => [node.id, node]));
  return Object.entries(companions).flatMap(([node, artifacts]) => {
    if (!Array.isArray(artifacts) || !byId.has(node)) return [];
    return artifacts.map(artifact => ({ node, title: titleOf(display?.titles, node), artifact }));
  });
}

function pagesSection(pages) {
  if (!pages.length) {
    return `<section class="wp-section">
    <div class="fs-hd"><h2 class="t-sect">HTML pages</h2></div>
    <div class="card flat wp-empty">No HTML pages declared.</div>
  </section>`;
  }
  return `<section class="wp-section wp-pages">
    <div class="fs-hd"><h2 class="t-sect">HTML pages</h2><span class="t-meta fs-r">${pages.length} declared</span></div>
    <div class="lrows">
      ${pages.map(({ node, title, artifact }) => `<div class="lrow"><code class="id">${escapeHtml(node)}</code><div class="words"><b>${escapeHtml(title)}</b><div class="t-meta">Artifact <code>${escapeHtml(artifact)}</code> gets an HTML page.</div></div></div>`).join('\n')}
    </div>
  </section>`;
}

function warningSection(title, warnings, intro) {
  if (!warnings.length) return '';
  return `<section class="wp-section">
    <div class="fs-hd"><h2 class="t-sect">${escapeHtml(title)}</h2><span class="pill warn fs-r">${warnings.length}</span></div>
    <div class="card flat wp-warning">
      <p class="t-body dim">${escapeHtml(intro)}</p>
      <ul class="t-body">${warnings.map(warning => `<li>${escapeHtml(messageOf(warning))}</li>`).join('')}</ul>
    </div>
  </section>`;
}

function layersOf(nodes) {
  const depth = new Map();
  for (const node of nodes) {
    const needs = needsOf(node);
    depth.set(node.id, needs.length ? Math.max(...needs.map(id => depth.get(id) ?? 0)) + 1 : 0);
  }
  const layers = [];
  for (const node of nodes) {
    const at = depth.get(node.id) ?? 0;
    (layers[at] ||= []).push(node);
  }
  return layers;
}

function needsOf(node) {
  return Array.isArray(node?.needs) ? node.needs : [];
}

function revisionEdgesOf(node) {
  if (!isMap(node?.options)) return [];
  return Object.values(node.options).flatMap(option => {
    if (effectOf(option) !== 'revise' || typeof option?.reruns !== 'string') return [];
    return [{ kind: 'revise', from: node.id, to: option.reruns }];
  });
}

function countTile(value, label) {
  return `<div class="card flat wp-count"><b>${value}</b><span class="t-meta">${escapeHtml(label)}</span></div>`;
}

function sourceWords(from) {
  if (from === 'project') return 'Project workflow';
  if (from === 'eject') return 'Ejected built-in';
  if (from === 'overlay') return 'Built-in with project overlay';
  if (from === 'builtin') return 'Built-in workflow';
  if (from === 'generated') return 'Generated project workflow';
  return 'Resolved workflow';
}

function effectOf(option) {
  return isMap(option) && typeof option.effect === 'string' ? option.effect : String(option);
}

function baseName(file) {
  return String(file).split(/[\\/]/).pop();
}

function messageOf(warning) {
  return typeof warning === 'string' ? warning : warning?.message ?? String(warning);
}

function isMap(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function json(value) {
  return JSON.stringify(String(value)).replace(/</g, '\\u003c');
}
