import express from 'express';
import mongoose from 'mongoose';
import request from 'supertest';
import { api, connectTestDb, disconnectTestDb } from './helpers';
import * as database from '../src/config/database';
import { logger } from '../src/config/logger';
import { redactUrl, requestId, requestLogger } from '../src/middlewares/requestLog.middleware';
import { maskEmail } from '../src/services/email.service';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

beforeAll(connectTestDb);
afterAll(disconnectTestDb);
afterEach(() => jest.restoreAllMocks());

describe('GET /api/health', () => {
  it('answers 200 with the same body as before when MongoDB answers a ping', async () => {
    const res = await api().get('/api/health');
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(['status', 'timestamp', 'version']);
    expect(res.body).toMatchObject({ status: 'ok', version: '1.0.0' });
    expect(new Date(res.body.timestamp).toString()).not.toBe('Invalid Date');
  });

  it('answers 503 when the database is unavailable', async () => {
    jest.spyOn(database, 'checkDatabase').mockResolvedValueOnce(false);
    jest.spyOn(logger, 'warn').mockImplementation(() => logger);
    const res = await api().get('/api/health');
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ status: 'error', version: '1.0.0', message: 'Database unavailable' });
    expect(logger.warn).toHaveBeenCalledWith('Health check failed: database unavailable', expect.objectContaining({ requestId: expect.any(String) }));
  });
});

describe('checkDatabase', () => {
  it('is true while connected', async () => {
    await expect(database.checkDatabase()).resolves.toBe(true);
  });

  it('is false when the ping fails', async () => {
    jest.spyOn(mongoose.connection.db!, 'command').mockRejectedValueOnce(new Error('connection reset'));
    await expect(database.checkDatabase()).resolves.toBe(false);
  });

  it('is false when the ping does not answer in time', async () => {
    jest.spyOn(mongoose.connection.db!, 'command').mockReturnValueOnce(new Promise(() => undefined));
    await expect(database.checkDatabase(50)).resolves.toBe(false);
  });

  it('is false when the connection is not open', async () => {
    const neverOpened = mongoose.createConnection();
    expect(neverOpened.readyState).toBe(mongoose.ConnectionStates.disconnected);
    await expect(database.checkDatabase(2000, neverOpened)).resolves.toBe(false);
  });
});

describe('request ids', () => {
  it('gives every response an X-Request-Id', async () => {
    const a = await api().get('/api/health');
    const b = await api().get('/api/repositories/nobody/nothing');
    expect(a.headers['x-request-id']).toMatch(UUID);
    expect(b.headers['x-request-id']).toMatch(UUID);
    expect(a.headers['x-request-id']).not.toBe(b.headers['x-request-id']);
  });

  it('keeps a valid incoming id so a request can be followed through a proxy', async () => {
    const res = await api().get('/api/health').set('X-Request-Id', 'edge-1234.abc');
    expect(res.headers['x-request-id']).toBe('edge-1234.abc');
  });

  it('replaces an incoming id that is too long or has unsafe characters', async () => {
    for (const bad of ['a'.repeat(129), 'two words', 'line\tbreak', '<script>']) {
      const res = await api().get('/api/health').set('X-Request-Id', bad);
      expect(res.headers['x-request-id']).toMatch(UUID);
    }
  });
});

describe('redactUrl', () => {
  it('hides the values of sensitive query parameters and keeps the rest', () => {
    expect(redactUrl('/api/auth/verify-email?token=abc.def.ghi')).toBe('/api/auth/verify-email?token=[redacted]');
    expect(redactUrl('/api/x?page=2&resetToken=s3cret&q=hello')).toBe('/api/x?page=2&resetToken=[redacted]&q=hello');
    expect(redactUrl('/api/x?code=1&api_key=2&password=3')).toBe('/api/x?code=[redacted]&api_key=[redacted]&password=[redacted]');
  });

  it('leaves URLs without a query untouched', () => {
    expect(redactUrl('/api/repositories/demo/app/pulls/2')).toBe('/api/repositories/demo/app/pulls/2');
  });
});

describe('requestLogger', () => {
  const app = express();
  app.use(requestId, requestLogger);
  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }));
  app.get('/api/ok', (_req, res) => res.json({ fine: true }));
  app.get('/api/missing', (_req, res) => res.status(404).json({}));
  app.get('/api/broken', (_req, res) => res.status(500).json({}));

  it('logs one info line per request with its id, redacted URL, status and duration', async () => {
    const info = jest.spyOn(logger, 'info').mockImplementation(() => logger);
    const res = await request(app).get('/api/ok?token=secret-value&page=3').set('X-Request-Id', 'req-42');
    await new Promise((r) => setImmediate(r));
    expect(info).toHaveBeenCalledTimes(1);
    const [message, entry] = info.mock.calls[0] as unknown as [string, Record<string, unknown>];
    expect(message).toBe('request');
    expect(entry).toMatchObject({ requestId: 'req-42', method: 'GET', url: '/api/ok?token=[redacted]&page=3', status: 200 });
    expect(typeof entry.durationMs).toBe('number');
    expect(JSON.stringify(entry)).not.toContain('secret-value');
    expect(res.headers['x-request-id']).toBe('req-42');
  });

  it('logs client errors at info and server errors at warn', async () => {
    const info = jest.spyOn(logger, 'info').mockImplementation(() => logger);
    const warn = jest.spyOn(logger, 'warn').mockImplementation(() => logger);
    await request(app).get('/api/missing');
    await request(app).get('/api/broken');
    await new Promise((r) => setImmediate(r));
    expect(info).toHaveBeenCalledWith('request', expect.objectContaining({ status: 404 }));
    expect(warn).toHaveBeenCalledWith('request', expect.objectContaining({ status: 500 }));
  });

  it('skips successful health checks, which monitors call all day', async () => {
    const info = jest.spyOn(logger, 'info').mockImplementation(() => logger);
    await request(app).get('/api/health');
    await new Promise((r) => setImmediate(r));
    expect(info).not.toHaveBeenCalled();
  });
});

describe('maskEmail', () => {
  it('keeps only the first letter and the domain', () => {
    expect(maskEmail('deepika@example.com')).toBe('d***@example.com');
    expect(maskEmail('not-an-email')).toBe('***');
  });
});
