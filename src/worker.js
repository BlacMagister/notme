export default {
  fetch(request) {
    const path = new URL(request.url).pathname;
    if (path !== "/" && path !== "/health") {
      return new Response("Not found", { status: 404 });
    }
    if (request.method !== "GET") {
      return new Response(null, { status: 405, headers: { Allow: "GET" } });
    }
    return Response.json({ service: "notme", status: "ok" }, {
      headers: { "Cache-Control": "no-store" }
    });
  }
};
