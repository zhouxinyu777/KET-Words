// Tiny HTTP client with an in-memory cookie jar for API tests against the
// QA backend. Built on Node's global fetch (no dependencies).

export class ApiClient {
  /**
   * @param {string} baseUrl e.g. http://127.0.0.1:3101
   * @param {{label?: string}} [opts]
   */
  constructor(baseUrl, { label = 'client' } = {}) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.label = label;
    /** @type {Map<string,string>} */
    this.cookies = new Map();
    this.history = [];
  }

  cookieHeader() {
    return [...this.cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
  }

  clearCookies() {
    this.cookies.clear();
  }

  /**
   * Low-level request. Never throws on HTTP error status.
   * @returns {Promise<{status:number, ok:boolean, headers:Headers, body:any, text:string, setCookies:string[], method:string, path:string}>}
   */
  async request(method, path, { body, headers = {}, rawBody, followRedirects = false } = {}) {
    const url = path.startsWith('http') ? path : `${this.baseUrl}${path}`;
    const finalHeaders = { Accept: 'application/json', ...headers };
    let payload;
    if (rawBody !== undefined) {
      payload = rawBody;
    } else if (body !== undefined) {
      finalHeaders['Content-Type'] = finalHeaders['Content-Type'] || 'application/json';
      payload = JSON.stringify(body);
    }
    const cookie = this.cookieHeader();
    if (cookie) finalHeaders.Cookie = cookie;

    const res = await fetch(url, {
      method,
      headers: finalHeaders,
      body: payload,
      redirect: followRedirects ? 'follow' : 'manual',
    });
    const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
    for (const sc of setCookies) {
      const [pair] = sc.split(';');
      const eq = pair.indexOf('=');
      if (eq === -1) continue;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1).trim();
      // Expired/empty cookie = deletion.
      if (value === '' || /max-age=0/i.test(sc)) this.cookies.delete(name);
      else this.cookies.set(name, value);
    }
    const text = await res.text();
    let parsed = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }
    const record = {
      method,
      path,
      url,
      status: res.status,
      ok: res.ok,
      headers: res.headers,
      body: parsed,
      text,
      setCookies,
      contentType: res.headers.get('content-type') || '',
      sentCookie: cookie || null,
    };
    this.history.push({ method, path, status: res.status });
    return record;
  }

  get(path, opts) {
    return this.request('GET', path, opts);
  }
  post(path, body, opts = {}) {
    return this.request('POST', path, { ...opts, body });
  }
  put(path, body, opts = {}) {
    return this.request('PUT', path, { ...opts, body });
  }
  patch(path, body, opts = {}) {
    return this.request('PATCH', path, { ...opts, body });
  }
  delete(path, body, opts = {}) {
    return this.request('DELETE', path, { ...opts, body });
  }
}

/** Best-effort extraction of the human-readable error message from an API error body. */
export function errorMessage(body) {
  if (body == null) return '';
  if (typeof body === 'string') return body;
  return body.error?.message || body.error || body.message || body.detail || JSON.stringify(body);
}
