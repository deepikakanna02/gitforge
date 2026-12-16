import crypto from 'crypto';
import { NextFunction, Request, Response } from 'express';
import { logger } from '@config/logger';

declare module 'express-serve-static-core' {
  interface Request {
    /** A short id for this request, sent back in the X-Request-Id header and written to every log line about it. */
    id?: string;
  }
}

/** Ids we accept from a caller (a proxy or the client): short and plain, so they are safe to log. */
const VALID_ID = /^[A-Za-z0-9._:-]{1,128}$/;

/**
 * Gives every request an id. A valid incoming X-Request-Id is kept, so a request can be followed
 * across a proxy; otherwise a new UUID is made. The id is returned in the X-Request-Id header.
 */
export function requestId(req: Request, res: Response, next: NextFunction): void {
  const incoming = req.get('x-request-id');
  req.id = incoming && VALID_ID.test(incoming) ? incoming : crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
}

/** Query parameters whose values must never reach the logs (email verification and reset tokens, and the like). */
const SENSITIVE = /token|code|secret|password|key|signature/i;

/** The URL with the values of sensitive query parameters replaced. */
export function redactUrl(url: string): string {
  const q = url.indexOf('?');
  if (q === -1) return url;
  const params = new URLSearchParams(url.slice(q + 1));
  for (const key of [...params.keys()]) {
    if (SENSITIVE.test(key)) params.set(key, '[redacted]');
  }
  const query = params.toString().replace(/%5Bredacted%5D/g, '[redacted]');
  return `${url.slice(0, q)}${query ? `?${query}` : ''}`;
}

/**
 * Writes one structured log line per finished request at info level (warn for 5xx):
 * id, method, URL with secrets redacted, status, duration, response size and the signed-in user.
 * Successful health checks are skipped, because uptime monitors call them all day.
 */
export function requestLogger(req: Request, res: Response, next: NextFunction): void {
  const started = process.hrtime.bigint();
  let logged = false;

  const log = (aborted: boolean) => {
    if (logged) return;
    logged = true;
    const status = aborted ? 499 : res.statusCode;
    if (!aborted && status < 400 && req.originalUrl.split('?')[0] === '/api/health') return;
    const user = (req as Request & { user?: { _id?: { toString(): string } } }).user;
    const entry = {
      requestId: req.id,
      method: req.method,
      url: redactUrl(req.originalUrl),
      status,
      durationMs: Math.round(Number(process.hrtime.bigint() - started) / 1e4) / 100,
      bytes: Number(res.getHeader('content-length')) || undefined,
      userId: user?._id?.toString(),
      ip: req.ip,
      ...(aborted && { aborted: true }),
    };
    if (status >= 500) logger.warn('request', entry);
    else logger.info('request', entry);
  };

  res.on('finish', () => log(false));
  res.on('close', () => log(!res.writableFinished));
  next();
}
