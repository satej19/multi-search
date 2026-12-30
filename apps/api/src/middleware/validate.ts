import type { Request, Response, NextFunction, RequestHandler } from 'express';
import type { z } from 'zod';
import { Errors } from '../lib/errors.js';

interface ValidationSchemas {
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
}

function formatIssues(error: z.ZodError): unknown {
  return error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
}

export function validate(schemas: ValidationSchemas): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (schemas.body) {
        const result = schemas.body.safeParse(req.body);
        if (!result.success) throw Errors.validation(formatIssues(result.error));
        req.body = result.data;
      }
      if (schemas.query) {
        const result = schemas.query.safeParse(req.query);
        if (!result.success) throw Errors.validation(formatIssues(result.error));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (req as any).validatedQuery = result.data;
      }
      if (schemas.params) {
        const result = schemas.params.safeParse(req.params);
        if (!result.success) throw Errors.validation(formatIssues(result.error));
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (req as any).validatedParams = result.data;
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
