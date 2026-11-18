// Shared BookLink API client. Depends on config.js (window.BOOKLINK_API_BASE).
(function () {
  const BASE = window.BOOKLINK_API_BASE || "http://localhost:8080";
  const TOKEN_KEY = "booklink_token";

  function getToken() { try { return localStorage.getItem(TOKEN_KEY); } catch (e) { return null; } }
  function setToken(t) { try { localStorage.setItem(TOKEN_KEY, t); } catch (e) {} }
  function clearToken() { try { localStorage.removeItem(TOKEN_KEY); } catch (e) {} }

  async function req(method, path, body, isForm) {
    const headers = {};
    const token = getToken();
    if (token) headers["Authorization"] = "Bearer " + token;
    const opts = { method, headers };
    if (body !== undefined && body !== null) {
      if (isForm) {
        opts.body = body; // FormData; browser sets multipart boundary
      } else {
        headers["Content-Type"] = "application/json";
        opts.body = JSON.stringify(body);
      }
    }
    let res;
    try {
      res = await fetch(BASE + path, opts);
    } catch (e) {
      const err = new Error("Can't reach the server. Is the backend running?");
      err.status = 0;
      throw err;
    }
    let data = null;
    const text = await res.text();
    if (text) { try { data = JSON.parse(text); } catch (e) { data = text; } }
    if (!res.ok) {
      const msg = data && data.message ? data.message : "Request failed (" + res.status + ")";
      const err = new Error(msg);
      err.status = res.status;
      err.data = data;
      if (res.status === 401) clearToken();
      throw err;
    }
    return data;
  }

  window.API = {
    base: BASE,
    token: { get: getToken, set: setToken, clear: clearToken },
    isLoggedIn: () => !!getToken(),
    get: (p) => req("GET", p),
    post: (p, b) => req("POST", p, b),
    patch: (p, b) => req("PATCH", p, b),
    del: (p) => req("DELETE", p),
    postForm: (p, fd) => req("POST", p, fd, true),
    photoUrl: (username) => BASE + "/provider/" + encodeURIComponent(username) + "/photo",
    logout: () => { clearToken(); },
    requireAuth: () => { if (!getToken()) { location.href = "login.html"; return false; } return true; }
  };
})();
