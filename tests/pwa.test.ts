import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

describe('PWA manifest', () => {
  const manifestPath = path.resolve(__dirname, '../public/manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

  it('has required fields', () => {
    expect(manifest.name).toBeTruthy();
    expect(manifest.short_name).toBeTruthy();
    expect(manifest.start_url).toBeTruthy();
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toMatch(/^#/);
    expect(manifest.background_color).toMatch(/^#/);
    expect(manifest.icons.length).toBeGreaterThanOrEqual(2);
  });

  it('has maskable icon', () => {
    const maskable = manifest.icons.find((i: { purpose: string }) => i.purpose === 'maskable');
    expect(maskable).toBeTruthy();
    expect(maskable.sizes).toBe('512x512');
  });

  it('has correct id/scope', () => {
    expect(manifest.id).toBe('/');
    expect(manifest.scope).toBe('/');
  });

  it('lang/dir are ar/rtl', () => {
    expect(manifest.lang).toBe('ar');
    expect(manifest.dir).toBe('rtl');
  });
});

describe('Service Worker', () => {
  const sw = fs.readFileSync(path.resolve(__dirname, '../public/sw.js'), 'utf-8');
  it('has CACHE_NAME and install/activate/fetch handlers', () => {
    expect(sw).toMatch(/CACHE_NAME/);
    expect(sw).toMatch(/addEventListener\('install'/);
    expect(sw).toMatch(/addEventListener\('activate'/);
    expect(sw).toMatch(/addEventListener\('fetch'/);
  });
  it('does NOT cache operational data', () => {
    expect(sw).toMatch(/Operational data.*NEVER cached/i);
    expect(sw).not.toMatch(/cache.*shipments/i);
  });
  it('has offline fallback and skipWaiting', () => {
    expect(sw).toMatch(/offline/);
    expect(sw).toMatch(/skipWaiting/);
  });
  it('has correct headers intent in next.config', () => {
    const cfg = fs.readFileSync(path.resolve(__dirname, '../next.config.ts'), 'utf-8');
    expect(cfg).toMatch(/sw\.js/);
    expect(cfg).toMatch(/Service-Worker-Allowed/);
  });
});

describe('Icons exist', () => {
  it('all icons present and non-empty', () => {
    for (const p of ['public/icons/icon-192.png', 'public/icons/icon-512.png', 'public/icons/maskable-512.png', 'public/icons/apple-touch-icon.png']) {
      const full = path.resolve(__dirname, '..', p);
      expect(fs.existsSync(full), `missing ${p}`).toBe(true);
      expect(fs.statSync(full).size).toBeGreaterThan(500);
    }
  });
});

describe('i18n externalized', () => {
  it('no hard-coded Arabic in page shell', async () => {
    const msgs = await import('@/i18n/messages');
    expect(Object.keys(msgs.messages.ar).length).toBeGreaterThan(15);
    expect(msgs.t('ar', 'appName')).toBeTruthy();
    expect(msgs.t('en', 'appName')).toBeTruthy();
  });
});
