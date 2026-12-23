import { mkdirSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import type { Plugin } from "vite";

const VIEWS = ["host", "customer", "shot"] as const;
type View = (typeof VIEWS)[number];

/**
 * view/{host,customer,shot}.json 을 읽어 HMR WebSocket 으로 넘기는 플러그인.
 * 브로드캐스트(mockup:changed)에는 내용을 싣지 않는다. 내용은 요청한 창에만 보낸다.
 */
export function mockupServer(): Plugin {
  return {
    name: "meeting-mockup",
    apply: "serve",
    configureServer(server) {
      const viewDir = path.join(
        process.env.DMES_MOCKUP_HOME || path.join(homedir(), ".dmes-mockup"),
        "view",
      );
      mkdirSync(viewDir, { recursive: true, mode: 0o700 });
      const file = (view: View) => path.join(viewDir, `${view}.json`);

      // 모든 화면 주소를 시안 페이지로 연다. 기존 더미 앱(index.html)은 이 서버에서 열리지 않는다.
      server.middlewares.use((req, _res, next) => {
        const [pathname = "/", query] = (req.url ?? "/").split("?");
        const last = pathname.slice(pathname.lastIndexOf("/") + 1);
        const isPage = !pathname.startsWith("/@") && (!last.includes(".") || /\.html?$/i.test(last));
        if (isPage) req.url = query === undefined ? "/mockup.html" : `/mockup.html?${query}`;
        next();
      });

      // 파일·폴더 감시는 원자적 교체(rename)와 폴더 삭제 뒤 재생성에서 끊긴다. view 파일의 stat 만 주기적으로 비교한다.
      const signature = () =>
        VIEWS.map((view) => {
          try {
            const s = statSync(file(view));
            return `${s.ino}:${s.mtimeMs}:${s.size}`;
          } catch {
            return "-";
          }
        }).join("|");
      let last = signature();
      const timer = setInterval(() => {
        const next = signature();
        if (next === last) return;
        last = next;
        server.ws.send({ type: "custom", event: "mockup:changed" });
      }, 300);
      server.httpServer?.once("close", () => clearInterval(timer));

      server.ws.on("mockup:get", async (data: { view?: unknown }, client) => {
        const view = VIEWS.find((v) => v === data?.view);
        if (!view) return;
        try {
          const state: unknown = JSON.parse(await readFile(file(view), "utf8"));
          client.send("mockup:state", { view, state });
        } catch (error) {
          // 파일 없음은 state: null(대기 화면). 그 밖(깨진 JSON 등)은 error — 창은 직전 화면을 유지한다.
          if ((error as NodeJS.ErrnoException).code === "ENOENT") {
            client.send("mockup:state", { view, state: null });
          } else {
            client.send("mockup:state", { view, error: true });
          }
        }
      });
    },
  };
}
