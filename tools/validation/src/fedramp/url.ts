export function webURL(value: string) {
  if (!/^https?:\/\/[^/]/i.test(value) || /[\s\\]|%(?![a-f0-9]{2})/i.test(value))
    throw new Error("Expected an absolute HTTP(S) URL.");
  const url = new URL(value);
  if (url.username || url.password) throw new Error("URLs must omit credentials.");
  url.hash = "";
  return url;
}
