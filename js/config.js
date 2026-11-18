// Backend API base.
// - On localhost it points at the local Spring Boot backend (:8080).
// - In production, set PROD_API_BASE to your deployed backend URL (Render),
//   e.g. "https://booklink-api.onrender.com" — then redeploy to Vercel.
(function () {
  var PROD_API_BASE = "https://REPLACE-WITH-YOUR-RENDER-BACKEND-URL";
  var isLocal = location.hostname === "localhost" || location.hostname === "127.0.0.1";
  window.BOOKLINK_API_BASE = window.BOOKLINK_API_BASE
    || (isLocal ? "http://localhost:8080" : PROD_API_BASE);
})();
