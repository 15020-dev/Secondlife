import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeImageUrlInput } from '../src/server/productionHelpers.ts';
import { getRouteTargetFromPath, sanitizeRedirectPath } from '../src/lib/routing.ts';
import { evaluateSingleMaterialCompatibility } from '../src/shared/compatibilityEngine.ts';
import { estimateMaterialImpact } from '../src/shared/intelligenceEngine.ts';
import { haversineDistanceKm, normalizeRegionSearchTerm } from '../src/shared/locationUtils.ts';
import { normalizeLocation } from '../src/shared/constants.ts';

describe('Security & Input Sanitizers', () => {
  it('allows safe https URLs and raster image data URIs', () => {
    assert.equal(sanitizeImageUrlInput('https://www.secondlife.web.id/photo.jpg'), 'https://www.secondlife.web.id/photo.jpg');
    assert.ok(sanitizeImageUrlInput('data:image/jpeg;base64,/9j/4AAQSkZJRg==')?.startsWith('data:image/jpeg;base64,'));
    assert.ok(sanitizeImageUrlInput('data:image/png;base64,iVBORw0KGgo=')?.startsWith('data:image/png;base64,'));
  });

  it('blocks dangerous protocols and SVG/HTML data URIs', () => {
    assert.equal(sanitizeImageUrlInput('javascript:alert(1)'), null);
    assert.equal(sanitizeImageUrlInput('data:text/html,<script>alert(1)</script>'), null);
    assert.equal(sanitizeImageUrlInput('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), null);
  });

  it('prevents open redirects and auth redirect loops', () => {
    assert.equal(sanitizeRedirectPath('//evil.example.com'), '/');
    assert.equal(sanitizeRedirectPath('https://evil.example.com/login'), '/');
    assert.equal(sanitizeRedirectPath('javascript:alert(1)'), '/');
    assert.equal(sanitizeRedirectPath('/login'), '/');
    assert.equal(sanitizeRedirectPath('/register?foo=1'), '/');
    assert.equal(sanitizeRedirectPath('/unknown-path'), '/');
    assert.equal(sanitizeRedirectPath('/textile?sort=recent'), '/textile?sort=recent');
  });

  it('maps valid application routes cleanly', () => {
    assert.deepEqual(getRouteTargetFromPath('/textile'), { tab: 'category', group: 'ITEMS' });
    assert.deepEqual(getRouteTargetFromPath('/organic'), { tab: 'category', group: 'FOOD' });
    assert.deepEqual(getRouteTargetFromPath('/about'), { tab: 'about' });
    assert.deepEqual(getRouteTargetFromPath('/ai-agent'), { tab: 'agent' });
    assert.deepEqual(getRouteTargetFromPath('/suppliers/42'), { tab: 'supplier' });
  });
});

describe('Domain Engines: Compatibility, Intelligence & Location', () => {
  it('scores matching textile material higher than mismatched material and flags missing data', () => {
    const req = {
      materialType: 'Denim',
      preferredColor: 'Biru',
      condition: 'Bagus / Utuh',
      requiredQuantity: 10,
      unit: 'meter',
      location: 'samarinda',
    };

    const goodMatch = evaluateSingleMaterialCompatibility(req, {
      id: 1,
      ownerId: 2,
      ownerName: 'Penjahit Samarinda',
      name: 'Kain Denim Biru Indigo',
      category: 'Tekstil',
      materialType: 'Denim',
      color: 'Biru',
      condition: 'Bagus / Utuh',
      quantity: 12,
      unit: 'meter',
      location: 'samarinda',
      availabilityStatus: 'available',
    });

    const missingDataItem = evaluateSingleMaterialCompatibility(req, {
      id: 2,
      ownerId: 3,
      ownerName: 'Supplier B',
      name: 'Kain Sisa',
      category: 'Tekstil',
      materialType: 'Katun',
      color: null,
      condition: null,
      quantity: 2,
      unit: 'meter',
      location: 'balikpapan',
      availabilityStatus: 'available',
    });

    assert.ok(goodMatch.compatibilityScore > missingDataItem.compatibilityScore);
    assert.ok(goodMatch.compatibilityScore >= 80);
    assert.ok(missingDataItem.missingAttributes.length >= 1);
  });

  it('calculates honest impact estimates without fabricating kg for services', () => {
    const denimImpact = estimateMaterialImpact({
      materialGroup: 'ITEMS',
      materialType: 'Denim',
      quantity: 10,
      unit: 'meter',
    });
    assert.equal(denimImpact.estimatedWeightKg, 4.2);

    const serviceImpact = estimateMaterialImpact({
      materialGroup: 'SERVICE',
      quantity: 1,
      unit: 'layanan',
    });
    assert.equal(serviceImpact.estimatedWeightKg, null);
  });

  it('normalizes Kalimantan regions and computes accurate haversine distance', async () => {
    const { formatDateByPreference } = await import('../src/shared/constants.ts');
    assert.equal(normalizeLocation('Kota Samarinda'), 'samarinda');
    assert.equal(normalizeRegionSearchTerm('Palangka Raya Kalteng'), 'palangkaraya kalimantan tengah');
    const dist = haversineDistanceKm(-0.4914, 117.146, -1.2379, 116.8529);
    assert.ok(dist > 80 && dist < 110);
    assert.equal(formatDateByPreference('2026-12-24T10:30:00Z', 'iso'), '2026-12-24');
    assert.ok(formatDateByPreference('2026-12-24T10:30:00Z', 'numeric').includes('2026'));
  });
});
