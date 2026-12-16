import { Request, Response, NextFunction } from 'express';
import { ApiError } from '@utils/ApiError';
import { redactUrl } from '@middlewares/requestLog.middleware';
import { logger } from '@config/logger';
import { env } from '@config/env';
import { ZodError } from 'zod';
import { Error as MongooseError } from 'mongoose';

export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction
): void => {
  let error = err;

  // Handle Zod validation errors
  if (err instanceof ZodError) {
    const errors = err.errors.map((e) => ({
      field: e.path.join('.'),
      message: e.message,
    }));
    error = new ApiError(422, 'Validation failed', errors);
  }

  // Handle Mongoose cast errors (invalid ObjectId etc.)
  if (err instanceof MongooseError.CastError) {
    error = new ApiError(400, `Invalid ${err.path}`);
  }

  // Malformed JSON bodies and oversized payloads from body-parser
  const status = (err as { status?: number; type?: string }).status;
  if (status === 400 && (err as { type?: string }).type === 'entity.parse.failed') {
    error = new ApiError(400, 'Request body is not valid JSON');
  } else if (status === 413) {
    error = new ApiError(413, 'Request body is too large');
  }

  // Multer upload errors (file too large, unexpected field)
  if (err.name === 'MulterError') {
    error = new ApiError(400, err.message);
  }

  // Handle Mongoose duplicate key errors
  const mongoErr = err as Error & { code?: number; keyValue?: Record<string, unknown> };
  if (mongoErr.name === 'MongoServerError' && mongoErr.code === 11000) {
    const field = Object.keys(mongoErr.keyValue || {})[0];
    error = new ApiError(409, `${field} already exists`);
  }

  // Handle Mongoose validation errors
  if (err instanceof MongooseError.ValidationError) {
    const errors = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    error = new ApiError(422, 'Validation failed', errors);
  }

  // Handle JWT errors
  if (err.name === 'JsonWebTokenError') {
    error = new ApiError(401, 'Invalid token');
  }

  if (err.name === 'TokenExpiredError') {
    error = new ApiError(401, 'Token expired');
  }

  if (!(error instanceof ApiError)) {
    logger.error('Unhandled error:', { requestId: req.id, message: err.message, stack: err.stack });
    error = new ApiError(500, 'Internal server error', [], false);
  }

  const apiError = error as ApiError;

  if (!apiError.isOperational) {
    logger.error('Non-operational error:', {
      message: err.message,
      stack: err.stack,
      url: redactUrl(req.originalUrl),
      method: req.method,
      requestId: req.id,
    });
  }

  res.status(apiError.statusCode).json({
    success: false,
    statusCode: apiError.statusCode,
    message: apiError.message,
    errors: apiError.errors,
    // Stack traces only for server errors, and only when explicitly enabled outside production.
    ...(apiError.statusCode >= 500 && env.EXPOSE_STACK === 'true' && env.NODE_ENV !== 'production' && { stack: err.stack }),
  });
};

export const notFoundHandler = (req: Request, _res: Response, next: NextFunction): void => {
  next(new ApiError(404, `Route ${req.originalUrl} not found`));
};
