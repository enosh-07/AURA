import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { ENV } from '../config/env.js';

export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  // Sanitize log output to prevent secret leaking in logs
  const errString = err instanceof Error ? err.stack || err.message : String(err);
  console.error('[API Error]:', errString.replace(/(key|token|secret|password)=([^\s&]+)/gi, '$1=[REDACTED]'));

  if (err instanceof ZodError) {
    res.status(400).json({
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Invalid request payload format.',
        details: err.flatten().fieldErrors,
      },
    });
    return;
  }

  // In production, mask raw internal errors to prevent leaking internal paths or database topology
  const isProd = ENV.NODE_ENV === 'production';
  const rawMessage = err instanceof Error ? err.message : 'Internal Server Error';
  const message = isProd && !rawMessage.startsWith('CORS_') && !rawMessage.startsWith('HOST_')
    ? 'An unexpected internal error occurred.'
    : rawMessage;

  res.status(500).json({
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message,
    },
  });
};
