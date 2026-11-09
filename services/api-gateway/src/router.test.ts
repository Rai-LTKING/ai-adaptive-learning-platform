import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveRoute } from './router';

test('routes Web & Mobile endpoints to the correct microservice and tier', () => {
  // LMS Core & Auth
  assert.deepEqual(resolveRoute('/api/auth/login'), {
    service: 'lms',
    upstreamPath: '/api/auth/login',
    tier: 'auth',
  });
  assert.deepEqual(resolveRoute('/api/courses?status=PUBLISHED&page=1'), {
    service: 'lms',
    upstreamPath: '/api/courses?status=PUBLISHED&page=1',
    tier: 'general',
  });
  assert.deepEqual(resolveRoute('/api/upload/image'), {
    service: 'lms',
    upstreamPath: '/api/upload/image',
    tier: 'upload',
  });
  assert.deepEqual(resolveRoute('/api/upload/download?url=https://res.cloudinary.com/x'), {
    service: 'lms',
    upstreamPath: '/api/upload/download?url=https://res.cloudinary.com/x',
    tier: 'general',
  });

  // Collab Service (REST + Socket.IO + Collab Upload)
  assert.deepEqual(resolveRoute('/socket.io/?EIO=4&transport=websocket'), {
    service: 'collab',
    upstreamPath: '/socket.io/?EIO=4&transport=websocket',
    tier: 'none',
  });
  assert.deepEqual(resolveRoute('/api/workspaces/w1/channels/c1/messages?limit=60'), {
    service: 'collab',
    upstreamPath: '/api/workspaces/w1/channels/c1/messages?limit=60',
    tier: 'general',
  });
  assert.deepEqual(resolveRoute('/api/conversations'), {
    service: 'collab',
    upstreamPath: '/api/conversations',
    tier: 'general',
  });
  assert.deepEqual(resolveRoute('/api/collab/upload'), {
    service: 'collab',
    upstreamPath: '/api/upload',
    tier: 'upload',
  });

  // Analytics Service
  assert.deepEqual(resolveRoute('/api/analytics/me/daily?days=14'), {
    service: 'analytics',
    upstreamPath: '/api/analytics/me/daily?days=14',
    tier: 'general',
  });

  // AI Service
  assert.deepEqual(resolveRoute('/api/ai/tutor/conversations/123/messages'), {
    service: 'ai',
    upstreamPath: '/api/ai/tutor/conversations/123/messages',
    tier: 'ai',
  });
  assert.deepEqual(resolveRoute('/internal/risk/recompute'), {
    service: 'ai',
    upstreamPath: '/internal/risk/recompute',
    tier: 'none',
  });

  // Health checks for all 4 services
  assert.deepEqual(resolveRoute('/api/health'), {
    service: 'lms',
    upstreamPath: '/api/health',
    tier: 'none',
  });
  assert.deepEqual(resolveRoute('/api/collab/health'), {
    service: 'collab',
    upstreamPath: '/health',
    tier: 'none',
  });
  assert.deepEqual(resolveRoute('/api/analytics/health'), {
    service: 'analytics',
    upstreamPath: '/health',
    tier: 'none',
  });
  assert.deepEqual(resolveRoute('/api/ai/health'), {
    service: 'ai',
    upstreamPath: '/health',
    tier: 'none',
  });

  // Unknown non-API path
  assert.equal(resolveRoute('/unknown-path'), null);
});

