const encoder = new TextEncoder();

export async function videoJobReceipts(secret, owner) {
  if (!secret || encoder.encode(secret).length < 32 || !owner) throw new Error("Video signing key unavailable");
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
  const message = id => encoder.encode(JSON.stringify(["video-job-v1", owner, id]));
  return {
    async issue(id) {
      const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, message(id)));
      const signature = Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
      return id + "." + signature;
    },
    async read(receipt) {
      const split = receipt.lastIndexOf(".");
      if (split <= 0) return null;
      const id = receipt.slice(0, split);
      const signature = receipt.slice(split + 1);
      if (!/^[0-9a-f]{64}$/.test(signature)) return null;
      const bytes = Uint8Array.from(signature.match(/../g), pair => parseInt(pair, 16));
      return await crypto.subtle.verify("HMAC", key, bytes, message(id)) ? id : null;
    },
  };
}
