import test from 'node:test';
import assert from 'node:assert/strict';
import { catalogListKey, shouldInvalidateCatalog } from './catalog-cache';

test('only successful staff writes invalidate the catalog cache', () => {
  assert.equal(shouldInvalidateCatalog('PUT', 200, 'INSTRUCTOR'), true);
  assert.equal(shouldInvalidateCatalog('DELETE', 204, 'ADMIN'), true);
  assert.equal(shouldInvalidateCatalog('POST', 400, 'ADMIN'), false, 'failed writes change nothing');
  assert.equal(shouldInvalidateCatalog('POST', 200, 'STUDENT'), false, 'lesson completion and video heartbeats keep the cache');
  assert.equal(shouldInvalidateCatalog('GET', 200, 'ADMIN'), false);
  assert.equal(shouldInvalidateCatalog('POST', 200, undefined), false);
});

test('catalog keys separate filters and versions', () => {
  assert.equal(catalogListKey('3', {}), 'cache:catalog:v3:::');
  assert.equal(catalogListKey('3', { category_id: 'C1', level: 'BEGINNER', search: ' Web Nâng ' }), 'cache:catalog:v3:c1:beginner:web%20n%C3%A2ng');
  assert.notEqual(catalogListKey('3', {}), catalogListKey('4', {}));
});
