import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { ENGINE_DIR, FIXTURES, ROOT, scratch, verb } from '../helpers.mjs';

const AUTHORED = path.join(FIXTURES, 'custom-workflow');
const FAMILY = path.join(ROOT, 'plugins/maister/skills/orchestrator-framework/assets/family.css');

function project(t) {
  const run = scratch(t, { type: 'preview', name: '2026-01-05-workflow-preview' });
  const home = path.join(run.root, '.maister/workflows');
  fs.cpSync(AUTHORED, home, { recursive: true });
  return {
    ...run,
    home,
    overlay: path.join(home, 'hardening.overlay.yml'),
    env: { CLAUDE_PROJECT_DIR: run.root },
    preview: name => path.join(home, `${name}.preview.html`),
  };
}

function preview(where, name, args = [], env = {}) {
  const result = verb(['preview-page', `--name=${name}`, ...args], undefined, { ...where.env, ...env });
  return { ...result, report: result.stdout ? JSON.parse(result.stdout) : null };
}

function span(text, open, close) {
  const from = text.indexOf(open);
  const to = text.indexOf(close, from + open.length);
  assert.ok(from >= 0 && to > from, `${open} … ${close}`);
  return text.slice(from + open.length, to).replace(/^\n/, '').replace(/\n$/, '');
}

function fakeOpener(t, where) {
  const dir = fs.mkdtempSync(path.join(path.dirname(where.dir), 'preview-opener-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const script = path.join(dir, 'opener.mjs');
  const log = path.join(dir, 'opened.log');
  fs.writeFileSync(script, "import fs from 'node:fs';\nfs.appendFileSync(process.argv[2], `${process.argv[3]}\\n`);\n");
  return {
    env: { MAISTER_NO_OPEN: '', MAISTER_OPENER: JSON.stringify([process.execPath, script, log]) },
    async opened() {
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline) {
        if (fs.existsSync(log) && fs.readFileSync(log, 'utf8').includes('\n')) break;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      return fs.existsSync(log) ? fs.readFileSync(log, 'utf8').split('\n').filter(Boolean) : [];
    },
  };
}

test('preview-page: a project workflow gets a self-contained branded page with the full resolved graph', t => {
  const where = project(t);
  const result = preview(where, 'release-audit', ['--no-open']);
  assert.equal(result.code, 0, result.stderr);
  assert.deepEqual(result.report.file, '.maister/workflows/release-audit.preview.html');
  assert.equal(result.report.opened, false);

  const file = where.preview('release-audit');
  const html = fs.readFileSync(file, 'utf8');
  assert.match(html, /<body class="fam">/);
  assert.equal(
    span(html, '/* family:styles */', '/* /family:styles */'),
    fs.readFileSync(FAMILY, 'utf8').replace(/\r\n?/g, '\n').replace(/\n$/, ''),
    'the page embeds the canonical Maister family CSS',
  );
  assert.match(html, /Release intake/);
  assert.match(html, /Scans finished\. Start the deep audit\?/);
  assert.match(html, /Release intake recorded &quot;needs_security&quot; as true/);
  assert.match(html, /Runs only if one of its dependencies failed or stopped\./);
  assert.match(html, /Child workflow audit-child\./);
  assert.match(html, /proceed/);
  assert.match(html, /No HTML pages declared\./);
  assert.doesNotMatch(html, /<link\b/i);
  assert.doesNotMatch(html, /(?:src|href)=["']https?:/i);

  const own = span(html, '/* workflow-preview:styles */', '/* /workflow-preview:styles */');
  assert.doesNotMatch(own, /#[0-9a-f]{3,8}\b|rgba?\(|prefers-color-scheme|font-family/i,
    'preview-only rules use the family tokens and typography');
});

test('preview-page: overlays and a profile change the page that is written', t => {
  const where = project(t);
  const result = preview(where, 'release-audit', [`--overlay=${where.overlay}`, '--profile=quick', '--no-open']);
  assert.equal(result.code, 0, result.stderr);
  const html = fs.readFileSync(where.preview('release-audit'), 'utf8');
  assert.match(html, /Quick bill of materials/);
  assert.match(html, /Profile: quick/);
  assert.match(html, /Overlay: hardening\.overlay\.yml/);
  assert.doesNotMatch(html, /data-node="rollback-notes"/);
});

test('preview-page: validation warnings put an unawaited step under dangling leaves', t => {
  const where = project(t);
  const overlay = path.join(where.home, 'loose-end.overlay.yml');
  fs.writeFileSync(overlay, [
    'extends: release-audit',
    'add:',
    '  loose-end:',
    '    uses: workflow:audit-child',
    '    needs: [report]',
    '',
  ].join('\n'));
  const result = preview(where, 'release-audit', [`--overlay=${overlay}`, '--no-open']);
  assert.equal(result.code, 0, result.stderr);
  const html = fs.readFileSync(where.preview('release-audit'), 'utf8');
  assert.match(html, /Dangling leaves/);
  assert.match(html, /added-node-no-dependents/);
  assert.match(html, /list the nodes that should wait for it under before:/);
  assert.ok(html.indexOf('Dangling leaves') < html.indexOf('Resolved graph'),
    'warnings appear before the graph');
});

test('preview-page: a built-in writes into the project and lists its checkpoint kinds and HTML pages', t => {
  const where = project(t);
  const result = preview(where, 'development', ['--no-open']);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(result.report.file, '.maister/workflows/development.preview.html');
  const html = fs.readFileSync(where.preview('development'), 'utf8');
  assert.match(html, /Built-in workflow/);
  assert.match(html, /specification/i);
  assert.match(html, /Artifact <code>spec<\/code> gets an HTML page\./);
  assert.match(html, /Checkpoint/);
  assert.match(html, /class="wp-layer single"/);
  assert.match(html, /class="wp-line wp-choices"/);
  assert.match(html, /\.fam \.wp-layer\.single \{ grid-template-columns:minmax\(280px,720px\); \}/);
  assert.match(html, /\.fam \.wp-line\.wp-choices \{ grid-template-columns:1fr; \}/);
  assert.match(html, /data-node="verification-approval" tabindex="0"/);
  assert.match(html, /id="wp-arrow-incoming"/);
  assert.match(html, /id="wp-arrow-outgoing"/);
  assert.match(html, /id="wp-arrow-revision"/);
  assert.match(html, /id="wp-arrow-revision" viewBox="0 0 12 12" markerWidth="12" markerHeight="12" refX="12" refY="6" orient="auto"/);
  assert.match(html, /"kind":"revise","from":"verification-approval","to":"verification"/);
  assert.match(html, /line\.setAttribute\('data-from', edge\.from\)/);
  assert.match(html, /addEventListener\('mouseenter'/);
  assert.match(html, /addEventListener\('focus'/);
  assert.match(html, /\.fam \.wp-edges \{[^}]*z-index:2/);
  assert.match(html, /\.fam \.wp-edge \{ fill:none; opacity:0;/);
  assert.match(html, /\.wp-edge\.incoming \{ stroke:var\(--info\)/);
  assert.match(html, /\.wp-edge\.outgoing \{ stroke:var\(--accent\)/);
  assert.match(html, /\.wp-edge\.revision \{ opacity:1; stroke:var\(--warn\); stroke-width:4;/);
  assert.match(html, /x1 = a\.left - stageBox\.left \+ stage\.scrollLeft/);
  assert.match(html, /y1 = a\.top - stageBox\.top \+ stage\.scrollTop \+ a\.height \/ 2/);
  assert.match(html, /x2 = b\.left - stageBox\.left \+ stage\.scrollLeft/);
  assert.match(html, /y2 = b\.top - stageBox\.top \+ stage\.scrollTop \+ b\.height \/ 2/);
  assert.match(html, /\(y1 - 32\).*\(y2 \+ 32\)/);
});

test('preview-page: an ejected built-in is distinguished from a project workflow', t => {
  const where = project(t);
  for (const extension of ['yml', 'md']) {
    fs.copyFileSync(
      path.join(ENGINE_DIR, 'workflows', `development.${extension}`),
      path.join(where.home, `development.${extension}`),
    );
  }
  const result = preview(where, 'development', ['--no-open']);
  assert.equal(result.code, 0, result.stderr);
  assert.match(fs.readFileSync(where.preview('development'), 'utf8'), /Ejected built-in/);
});

test('preview-page: it opens the generated file, while --no-open suppresses only the opener', async t => {
  const where = project(t);
  const opener = fakeOpener(t, where);
  const opened = preview(where, 'release-audit', [], opener.env);
  assert.equal(opened.code, 0, opened.stderr);
  assert.equal(opened.report.opened, true);
  assert.deepEqual(await opener.opened(), [where.preview('release-audit')]);

  const quiet = preview(where, 'release-audit', ['--no-open'], opener.env);
  assert.equal(quiet.code, 0, quiet.stderr);
  assert.equal(quiet.report.opened, false);
  assert.ok(fs.existsSync(where.preview('release-audit')));
  assert.deepEqual(await opener.opened(), [where.preview('release-audit')], 'no second opener call');
});

test('preview-page: an opener failure is a warning and leaves the generated file', t => {
  const where = project(t);
  const missing = path.join(path.dirname(where.dir), 'no-such-preview-opener');
  const result = preview(where, 'release-audit', [], {
    MAISTER_NO_OPEN: '',
    MAISTER_OPENER: JSON.stringify([missing]),
  });
  assert.equal(result.code, 0, result.stderr);
  assert.equal(result.report.opened, false);
  assert.match(result.report.open_reason, /ENOENT|no-such-preview-opener/);
  assert.match(result.stderr, /warning: the workflow preview did not open/);
  assert.ok(fs.existsSync(where.preview('release-audit')));
});
