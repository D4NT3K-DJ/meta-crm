export function notFound(req, res, next) {
  res.status(404);
  next(new Error(`Not found - ${req.originalUrl}`));
}

export function errorHandler(err, req, res, next) {
  // 1. Handle Zod schema validation errors cleanly (400 Bad Request)
  if (err.name === 'ZodError') {
    return res.status(400).json({
      error: 'Error de validación en la solicitud',
      details: err.errors?.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      })) || err.issues,
    });
  }

  // 2. Handle Prisma unique constraint violation (P2002 -> 409 Conflict)
  if (err.code === 'P2002') {
    const target = Array.isArray(err.meta?.target) ? err.meta.target.join(', ') : 'campo';
    return res.status(409).json({
      error: `Ya existe un registro con ese valor (${target}).`,
    });
  }

  // 3. Handle Prisma record not found (P2025 -> 404 Not Found)
  if (err.code === 'P2025') {
    return res.status(404).json({
      error: 'El recurso solicitado no fue encontrado.',
    });
  }

  // 4. Determine status code
  let status = err.status || err.statusCode;
  if (!status || status < 400 || status > 599) {
    status = (res.statusCode >= 400 && res.statusCode <= 599) ? res.statusCode : 500;
  }

  // Always log the full technical error server-side for internal auditing
  console.error(`[error] ${req.method} ${req.originalUrl} (Status ${status}) ->`, err);

  const isDev = process.env.NODE_ENV === 'development';

  // In production, sanitize 5xx messages to prevent leaking SQL/Prisma schemas or paths
  let safeMessage = err.message || 'Internal Server Error';
  if (status >= 500 && !isDev) {
    safeMessage = 'Error interno del servidor. Por favor intente más tarde.';
  }

  res.status(status).json({
    error: safeMessage,
    ...(isDev ? { stack: err.stack, code: err.code, details: err } : {}),
  });
}
