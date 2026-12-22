// cdp-client.mjs — 零依賴 minimal CDP client(Node 22 內建 WebSocket)
// 只用 Runtime.evaluate(等於喺 DevTools console 打嘢)— 唔用 Page.navigate/Emulation,
// 唔會注入自動化訊號,Cloudflare 偵測面最小。

export class CdpTab {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(typeof ev.data === "string" ? ev.data : String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const p = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) p.rej(new Error(JSON.stringify(msg.error)));
        else p.res(msg.result);
      }
    });
  }

  static connect(wsUrl) {
    return new Promise((resolve, reject) => {
      let ws;
      try {
        ws = new WebSocket(wsUrl);
      } catch (e) {
        return reject(e);
      }
      const timer = setTimeout(() => reject(new Error("WS 連接逾時")), 10000);
      ws.addEventListener("open", () => {
        clearTimeout(timer);
        resolve(new CdpTab(ws));
      });
      ws.addEventListener("error", (e) => {
        clearTimeout(timer);
        reject(new Error("WS 錯誤:" + (e?.message ?? "unknown")));
      });
    });
  }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const mid = ++this.id;
      const timer = setTimeout(() => {
        this.pending.delete(mid);
        reject(new Error(`CDP ${method} 逾時`));
      }, 120000);
      this.pending.set(mid, {
        res: (v) => {
          clearTimeout(timer);
          resolve(v);
        },
        rej: (e) => {
          clearTimeout(timer);
          reject(e);
        },
      });
      this.ws.send(JSON.stringify({ id: mid, method, params }));
    });
  }

  async evaluate(expression, { awaitPromise = false } = {}) {
    const r = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise,
      returnByValue: true,
    });
    if (r.exceptionDetails) {
      throw new Error(
        "evaluate 例外:" + (r.exceptionDetails.exception?.description ?? JSON.stringify(r.exceptionDetails)),
      );
    }
    return r.result?.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {}
  }
}

/** 攞 /json/list,搵出指定 origin 嘅 tab;冇就開一個(Chrome 111+ 要 PUT) */
export async function findOrCreateTab(port, urlPrefix) {
  const base = `http://127.0.0.1:${port}`;
  const list = await (await fetch(`${base}/json/list`)).json();
  const existing = list.find(
    (t) => t.type === "page" && (t.url || "").startsWith(urlPrefix),
  );
  if (existing) return existing;
  // Chrome 111+ 需要 PUT;舊版 GET
  let target = null;
  for (const method of ["PUT", "GET"]) {
    try {
      const res = await fetch(`${base}/json/new?url=${encodeURIComponent(urlPrefix)}`, { method });
      if (res.ok) {
        target = await res.json();
        break;
      }
    } catch {}
  }
  if (!target) throw new Error("開唔到新 tab(/json/new 失敗)");
  await new Promise((r) => setTimeout(r, 3000));
  return target;
}
