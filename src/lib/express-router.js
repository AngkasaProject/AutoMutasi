const { Hono } = require('hono');

class ResponseBuilder {
  constructor() {
    this.statusCode = 200;
    this.headers = new Headers();
    this.body = null;
    this.finished = false;
  }

  status(code) {
    this.statusCode = code;
    return this;
  }

  set(name, value) {
    if (typeof name === 'string') this.headers.set(name, String(value));
    else {
      for (const [header, headerValue] of Object.entries(name || {})) {
        this.headers.set(header, String(headerValue));
      }
    }
    return this;
  }

  setHeader(name, value) {
    this.headers.set(name, String(value));
  }

  json(value) {
    this.headers.set('content-type', 'application/json; charset=utf-8');
    this.body = JSON.stringify(value);
    this.finished = true;
    return this;
  }

  send(value) {
    this.body = value;
    this.finished = true;
    return this;
  }

  end(value) {
    this.body = value ?? null;
    this.finished = true;
    return this;
  }

  toResponse() {
    const body = this.statusCode === 204 || this.statusCode === 304 ? null : this.body;
    return new Response(body, { status: this.statusCode, headers: this.headers });
  }
}

function requestBodyLimit(pathname) {
  if (pathname.startsWith('/api/qris-profiles')) return 11 * 1024 * 1024;
  if (pathname.startsWith('/api/checkout-branding/logo')) return 2 * 1024 * 1024;
  return 32 * 1024;
}

async function readJsonBody(request, pathname) {
  if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) return undefined;
  const limit = requestBodyLimit(pathname);
  const contentLength = Number(request.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > limit) {
    const error = new Error('Payload terlalu besar');
    error.status = 413;
    throw error;
  }
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength > limit) {
    const error = new Error('Payload terlalu besar');
    error.status = 413;
    throw error;
  }
  if (!bytes.byteLength) return undefined;
  try {
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    const error = new Error('Body JSON tidak valid');
    error.status = 400;
    throw error;
  }
}

function createRouter() {
  const router = new Hono();
  const register = (method, path, ...handlers) => router.on(method, path, async context => {
    const request = context.req.raw;
    const url = new URL(request.url);
    const req = {
      params: context.req.param(),
      query: Object.fromEntries(url.searchParams.entries()),
      headers: Object.fromEntries(request.headers.entries()),
      method: request.method,
      path: url.pathname,
      originalUrl: `${url.pathname}${url.search}`,
      body: undefined,
      ip: request.headers.get('cf-connecting-ip') || context.env?.incoming?.socket?.remoteAddress || 'unknown',
      get(name) {
        return request.headers.get(name);
      }
    };
    const res = new ResponseBuilder();
    req.body = await readJsonBody(request, url.pathname);

    const dispatch = async index => {
      if (res.finished || index >= handlers.length) return;
      let nextError = null;
      let nextPromise = null;
      const next = error => {
        if (error) {
          nextError = error;
          return;
        }
        if (!nextPromise) nextPromise = dispatch(index + 1);
        return nextPromise;
      };
      await handlers[index](req, res, next);
      if (nextError) throw nextError;
      if (nextPromise) {
        const pending = nextPromise;
        nextPromise = null;
        await pending;
      }
    };

    await dispatch(0);
    return res.toResponse();
  });

  for (const method of ['GET', 'POST', 'PATCH', 'PUT', 'DELETE']) {
    router[method.toLowerCase()] = (path, ...handlers) => register(method, path, ...handlers);
  }
  return router;
}

module.exports = { createRouter };
