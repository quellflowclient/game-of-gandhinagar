import { defineConfig, loadEnv } from "vite";
import {seoPlugin} from './site/seo.mjs';

// The same API handlers run locally and in Vercel. Secrets stay in the server.
function devApi(env) {
  return {
    name: "dev-api",
    configureServer(server) {
      server.middlewares.use("/api/turn",async(req,res)=>{
        const {createTurnHandler}=await server.ssrLoadModule("/api/turn.js");
        const shim={setHeader:(...a)=>res.setHeader(...a),status(code){res.statusCode=code;return shim;},json(data){res.setHeader("Content-Type","application/json");res.end(JSON.stringify(data));}};
        await createTurnHandler(env)(req,shim);
      });
      for (const endpoint of ['ai', 'characters', 'leads', 'push', 'notifications']) {
      let handler;
      server.middlewares.use(`/api/${endpoint}`, async (req, res) => {
        const shim = {
          setHeader: (...args) => res.setHeader(...args),
          status(code) { res.statusCode = code; return shim; },
          json(obj) { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(obj)); },
        };
        try {
          let raw = '', size = 0;
          for await (const chunk of req) { size += chunk.length; if (size > 64000) return shim.status(413).json({ error: 'Request too large.' }); raw += chunk; }
          req.body = raw ? JSON.parse(raw) : {};
          req.query = Object.fromEntries(new URL(req.url, 'http://localhost').searchParams);
          if (!handler) {
            const module = await server.ssrLoadModule(`/api/${endpoint}.js`);
            handler = module[{ai:'createAIHandler',characters:'createCharactersHandler',leads:'createLeadsHandler',push:'createPushHandler',notifications:'createNotificationsHandler'}[endpoint]](env);
          }
          await handler(req, shim);
        } catch { shim.status(400).json({ error: 'Invalid API request.' }); }
      });
      // Handlers close over shared validation modules. Refresh those closures
      // when their schemas change, so new admin fields are not silently dropped.
      server.watcher.on('change', file => { if (/[/\\](api|server)[/\\]|[/\\]src[/\\](systems|data)[/\\]/.test(file)) handler = null; });
      }
    },
  };
}

// Dev-only: /admin and every /admin/<page> load the admin app (same as vercel.json).
function adminRoutes() {
  const middleware = (req,res,next) => {
    const [path,query] = (req.url || "").split("?");
    if(path==="/admin.html"){res.statusCode=302;res.setHeader("Location","/admin"+(query?"?"+query:""));return res.end();}
    if(path==="/admin"||(path.startsWith("/admin/")&&!path.includes(".")))req.url="/admin/index.html"+(query?"?"+query:"");
    next();
  };
  return {name:"admin-routes",configureServer(server){server.middlewares.use(middleware);},configurePreviewServer(server){server.middlewares.use(middleware);}};
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    plugins: [seoPlugin(), devApi(env), adminRoutes()],
    build: {
      target: ["chrome98", "edge98", "firefox94", "safari15.4"], // explicit mobile baseline, including top-level await
      chunkSizeWarningLimit: 1200,
      // AudioWorklet scripts stay on the game origin, including under a restrictive CSP.
      assetsInlineLimit: filePath => filePath.endsWith('voice-relay-worklet.js') ? false : undefined,
      // Separate admin page: players never download the admin code.
      rollupOptions: {
        input: { main: "index.html", admin: "admin/index.html" },
        // three.js is the heaviest dependency; cache it as its own file so
        // game-code updates do not invalidate the whole engine download.
        output: { manualChunks: { three: ["three"] } },
      },
    },
  };
});
