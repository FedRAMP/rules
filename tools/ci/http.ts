import { webURL } from "../validation/src/fedramp/url";
import { lookup } from "node:dns/promises";
import { BlockList, isIP } from "node:net";

export { webURL };

// Only globally routable unicast destinations. Keep IPv4-mapped IPv6,
// translation, tunneling and special-use networks out of both request paths.
const reserved = new BlockList();
for (const cidr of [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "168.63.129.16/32",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.88.99.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "198.51.100.0/24",
  "203.0.113.0/24",
  "224.0.0.0/3",
  "2001::/23",
  "2001:db8::/32",
  "2002::/16",
  "3fff::/20",
]) {
  const [address, bits] = cidr.split("/");
  reserved.addSubnet(address!, Number(bits), isIP(address!) === 6 ? "ipv6" : "ipv4");
}

export function isPublic(address: string) {
  if (isIP(address) === 4) return !reserved.check(address);
  return isIP(address) === 6 && /^[23]/.test(address) && !reserved.check(address, "ipv6");
}

type Method = "HEAD" | "GET";
type Reply = { status: number; redirect?: string };
export type Transport = {
  resolve(host: string): Promise<string[]>;
  request(url: URL, address: string, method: Method, ms: number): Promise<Reply>;
};

class Unavailable extends Error {}

const transport: Transport = {
  async resolve(host) {
    const answers = await lookup(host, { all: true });
    return answers.sort((a, b) => a.family - b.family).map((a) => a.address);
  },
  async request(url, address, method, ms) {
    const port = url.port || (url.protocol === "https:" ? "443" : "80");
    const ip = isIP(address) === 6 ? "[" + address + "]" : address;
    // Pin the vetted DNS answer while retaining the original Host and TLS name.
    // Disable curlrc, proxies, URL expansion and automatic redirects.
    const cmd = [
      "curl",
      "--disable",
      "--silent",
      "--globoff",
      "--noproxy",
      "*",
      "--proto",
      "=https,http",
      "--max-time",
      String(ms / 1000),
      "--max-filesize",
      "1048576",
      "--output",
      "/dev/null",
      "--user-agent",
      "FedRAMP-rules-link-check",
      "--write-out",
      "%{response_code}\n%{redirect_url}",
      ...(method === "HEAD" ? ["--head"] : []),
      ...(url.hostname === ip ? [] : ["--resolve", url.hostname + ":" + port + ":" + ip]),
      "--url",
      url.href,
    ];
    const proc = Bun.spawn(cmd, {
      env: { PATH: process.env.PATH },
      stdout: "pipe",
      stderr: "ignore",
    });
    const [exit, output] = await Promise.all([proc.exited, proc.stdout.text()]);
    const [code, redirect] = output.split("\n");
    const status = Number(code);
    if (exit === 2 || exit === 3 || exit === 127 || proc.signalCode)
      throw new Unavailable("curl could not run the request (exit " + exit + ").");
    // Exit 63 means the response exceeded our download cap. Headers suffice.
    if ((exit && exit !== 63) || !status)
      throw new Error(exit === 28 ? "Timed out" : "Network request failed (curl " + exit + ")");
    return { status, redirect };
  },
};

async function follow(start: URL, method: Method, client: Transport, deadline: number) {
  let url = start;
  for (let hop = 0; hop <= 5; hop++) {
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error("Timed out");
    const addresses = isIP(host)
      ? [host]
      : await new Promise<string[]>((resolve, reject) => {
          const timer = setTimeout(() => reject(new Error("DNS timeout")), remaining);
          client
            .resolve(host)
            .then(resolve, reject)
            .finally(() => clearTimeout(timer));
        });
    if (!addresses.length || !addresses.every(isPublic))
      return { warning: "Non-public destination blocked" };
    const ms = deadline - Date.now();
    if (ms <= 0) throw new Error("Timed out");
    const { status, redirect } = await client.request(url, addresses[0]!, method, ms);
    if (status < 300 || status >= 400 || !redirect) return { status };
    try {
      url = webURL(new URL(redirect, url).href);
    } catch {
      return { warning: "Invalid or unsafe redirect" };
    }
  }
  return { warning: "Redirect limit reached" };
}

export async function probe(url: URL, client = transport): Promise<string | undefined> {
  if (client === transport && !Bun.which("curl"))
    throw new Unavailable("Install curl for test:links.");
  const deadline = Date.now() + 10_000;
  let warning = "Timed out";
  for (const method of ["HEAD", "GET", "GET"] as const) {
    try {
      const result = await follow(url, method, client, deadline);
      if (result.warning) return result.warning;
      const status = result.status!;
      if (status >= 200 && status < 300) return;
      warning = "HTTP " + status;
      if (method === "GET" && status !== 408 && status !== 429 && status < 500) break;
    } catch (error) {
      if (error instanceof Unavailable || (error as NodeJS.ErrnoException)?.syscall === "spawn")
        throw error;
      warning = error instanceof Error ? error.message : String(error);
    }
    if (Date.now() >= deadline) break;
  }
  return warning;
}
