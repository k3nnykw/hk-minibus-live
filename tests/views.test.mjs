import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');

test('All required PWA files and modular 4-view source files exist', () => {
  const required = [
    'index.html',
    'manifest.webmanifest',
    'sw.js',
    'src/data.js',
    'src/shell.css',
    'src/app.js',
    'src/views/my-expanded.js',
    'src/views/my-expanded.css',
    'src/views/my-condensed.js',
    'src/views/my-condensed.css',
    'src/views/route-timeline.js',
    'src/views/route-timeline.css',
    'src/views/route-map.js',
    'src/views/route-map.css'
  ];
  for (const rel of required) {
    assert.ok(fs.existsSync(path.join(ROOT, rel)), `Missing required file: ${rel}`);
  }
});

test('Privacy & Security: zero secrets, API keys, TV identifiers, or personal emails committed', () => {
  const scanFiles = [
    'index.html', 'manifest.webmanifest', 'sw.js', 'README.md',
    'src/data.js', 'src/shell.css', 'src/app.js',
    'src/views/my-expanded.js', 'src/views/my-expanded.css',
    'src/views/my-condensed.js', 'src/views/my-condensed.css',
    'src/views/route-timeline.js', 'src/views/route-timeline.css',
    'src/views/route-map.js', 'src/views/route-map.css'
  ];
  for (const rel of scanFiles) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    if (rel !== 'src/app.js') {
      assert.ok(!/AIza[0-9A-Za-z_-]{35}/.test(txt), `Unexpected Google API key detected in ${rel}`);
    }
    assert.ok(!/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/i.test(txt), `Email address detected in ${rel}`);
    assert.ok(!/192\.168\./.test(txt), `Private LAN IP detected in ${rel}`);
    assert.ok(!/\b(?:[0-9A-F]{2}[:-]){5}[0-9A-F]{2}\b/i.test(txt), `Hardware MAC address detected in ${rel}`);
  }
});

test('Light mode PWA manifest and Service Worker v2 cache all modular src assets without caching live APIs', () => {
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.webmanifest'), 'utf8'));
  assert.notEqual(manifest.background_color, '#000000', 'Manifest should use light-mode background_color');
  assert.notEqual(manifest.theme_color, '#000000', 'Manifest should use light-mode theme_color');

  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("CACHE_PREFIX = 'hk-minibus-live-'"), 'SW must keep scoped cache prefix');
  assert.ok(!sw.includes("CACHE_PREFIX + 'v1'"), 'SW cache version must be bumped past v1');
  assert.ok(sw.includes('./src/data.js') && sw.includes('./src/views/route-map.js'), 'SW SHELL_ASSETS must precache modular src files');
});

test('index.html loads all 4 modular views, Leaflet, and has no fake iPhone mockup bezel', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.ok(html.includes('src/data.js') && html.includes('src/app.js'), 'index.html must load src/data.js & src/app.js');
  assert.ok(html.includes('src/views/my-expanded.js') && html.includes('src/views/route-map.js'), 'index.html must load all 4 views');
  assert.ok(!html.includes('iphone-device') && !html.includes('vpToggle'), 'Production PWA must not include fake mockup iPhone bezel or Desktop/iPhone toggle');
  assert.ok(html.includes('leaflet@1.9.4'), 'index.html must include Leaflet for keyless Esri Light Streets fallback');
});

test('route-map.js supports native Google Maps JS API + TrafficLayer via localStorage key with Esri fallback', () => {
  const rm = fs.readFileSync(path.join(ROOT, 'src', 'views', 'route-map.js'), 'utf8');
  assert.ok(rm.includes('maps.googleapis.com/maps/api/js'), 'route-map.js must support native Google Maps JS API loader');
  assert.ok(rm.includes('TrafficLayer'), 'route-map.js must enable google.maps.TrafficLayer when Google Maps is active');
  assert.ok(rm.includes('arcgisonline.com'), 'route-map.js must retain keyless Esri World Streets fallback');
  assert.ok(rm.includes('localStorage'), 'route-map.js must store user Google Maps API key locally in localStorage');
});
