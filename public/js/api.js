// Small API helper around fetch. Stores JWT in localStorage.
const API = {
  tokenKey: 'oneflow_token',

  getToken() {
    return localStorage.getItem(this.tokenKey);
  },

  setToken(token) {
    if (token) localStorage.setItem(this.tokenKey, token);
    else localStorage.removeItem(this.tokenKey);
  },

  async request(path, options = {}) {
    const headers = options.headers ? { ...options.headers } : {};
    const token = this.getToken();
    if (token) headers.Authorization = `Bearer ${token}`;

    const isFormData = options.body instanceof FormData;
    if (options.body && !isFormData && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const res = await fetch(path, { ...options, headers });
    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json() : await res.text();

    if (!res.ok) {
      const message = data && data.error ? data.error : `Request failed (${res.status})`;
      const err = new Error(message);
      err.status = res.status;
      err.data = data;
      throw err;
    }

    return data;
  },

  get(path) {
    return this.request(path);
  },

  post(path, body) {
    return this.request(path, { method: 'POST', body: JSON.stringify(body) });
  },

  put(path, body, isFormData = false) {
    return this.request(path, {
      method: 'PUT',
      body: isFormData ? body : JSON.stringify(body)
    });
  },

  patch(path, body) {
    return this.request(path, { method: 'PATCH', body: JSON.stringify(body) });
  },

  del(path) {
    return this.request(path, { method: 'DELETE' });
  }
};
