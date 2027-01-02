// RxCode pins this MotionSwift signing key in production-trust.json. Rotate
// only after a compatible client ships. Never print the certificate on failure.
import { createPrivateKey, createPublicKey } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const keyId = "fc-59d3148bb2ad79f06d83aa4671b4734b";
const publicKey = "T/zYKvaf62WAAq1Bi0U6WoEVOgqmCkqiDsy5heox/kA=";
const id = "app.rxlab.extensions.motionswift";

function loadCertificate() {
  try {
    const cert = JSON.parse(process.env.FLOWCY_EXTENSION_CERTIFICATE);
    delete process.env.FLOWCY_EXTENSION_CERTIFICATE;
    if (cert.format !== "flowcy-extension-v1" || cert.scope !== "motionswift" ||
        cert.keyId !== keyId || cert.publicKey !== publicKey ||
        !/^fext_[A-Za-z0-9_-]{43}$/.test(cert.token)) throw new Error();
    const key = createPrivateKey({
      format: "jwk",
      key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(publicKey, "base64").toString("base64url"),
             d: Buffer.from(cert.privateKey, "base64").toString("base64url") },
    });
    const derived = createPublicKey(key).export({ format: "jwk" });
    if (Buffer.from(derived.x, "base64url").toString("base64") !== publicKey) throw new Error();
    return cert;
  } catch {
    throw new Error("Expected the trusted MotionSwift FLOWCY_EXTENSION_CERTIFICATE in production");
  }
}

const [mode, dir, tag] = process.argv.slice(2);
const cert = loadCertificate();
if (mode === "check") {
  console.log("The production certificate matches the MotionSwift key trusted by RxCode.");
} else {
  const metadata = join(dir, "metadata.json");
  const signature = join(dir, "signature.json");
  const release = JSON.parse(readFileSync(metadata));
  if (release.id !== id || tag !== "v" + release.version) throw new Error("Unexpected extension or tag");
  if (mode === "sign") {
    const cli = process.env.RXCODE_CLI;
    execFileSync(cli, ["sign", "--metadata", metadata, "--key-env", "EXTENSION_PRIVATE_KEY",
      "--key-id", keyId, "--output", signature], {
      env: { ...process.env, EXTENSION_PRIVATE_KEY: cert.privateKey }, stdio: "inherit",
    });
    const keys = join(dir, "keys.json");
    writeFileSync(keys, JSON.stringify({ [keyId]: publicKey }));
    execFileSync(cli, ["verify", "--archive", join(dir, "MotionSwift.zip"), "--envelope", signature,
      "--keys", keys], { stdio: "inherit" });
  } else if (mode === "publish") {
    const signed = JSON.parse(readFileSync(signature));
    if (signed.keyId !== keyId || signed.id !== id || signed.version !== release.version ||
        signed.sha256 !== release.sha256) throw new Error("Mismatched signed release");
    execFileSync("bash", ["scripts/rxcode-publish.sh", dir], {
      env: { ...process.env, FLOWCY_EXTENSION_TOKEN: cert.token, ACCEPTED_SHA256: "" }, stdio: "inherit",
    });
  } else {
    throw new Error("Expected check, sign or publish");
  }
}
