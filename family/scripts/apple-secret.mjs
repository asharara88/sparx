#!/usr/bin/env node
/**
 * Makes the "Secret Key" Supabase's Apple provider asks for, from the .p8 key Apple lets you
 * download once (README, "Apple sign-in"). Apple accepts it for at most six months: run this
 * again before then and paste the new one into Supabase, or Apple sign-in stops.
 *
 *   node scripts/apple-secret.mjs --p8 ~/Downloads/AuthKey_ABC123DEFG.p8 \
 *     --team TEAMID1234 --key ABC123DEFG --client com.elnunu.web
 *
 * --key may be left out when the file keeps Apple's name (AuthKey_<KEY ID>.p8).
 * Nothing is sent anywhere: the key is read, the token printed, and that is all.
 * No dependencies: Node's own crypto signs it (ES256, as Apple asks).
 */
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { createPrivateKey, sign } from "node:crypto";

const MAX_SECONDS = 15777000; // Apple's limit: six months.

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : undefined;
}

const p8 = arg("p8");
const team = arg("team");
const client = arg("client");
const key = arg("key") ?? (p8 ? basename(p8).match(/^AuthKey_([A-Z0-9]{10})\.p8$/)?.[1] : undefined);

if (!p8 || !team || !client || !key) {
  console.error("Usage: node scripts/apple-secret.mjs --p8 <AuthKey_XXXX.p8> --team <Team ID> --client <Services ID> [--key <Key ID>]");
  process.exit(1);
}

const b64url = (buf) => Buffer.from(buf).toString("base64url");
const now = Math.floor(Date.now() / 1000);
const header = { alg: "ES256", kid: key, typ: "JWT" };
const claims = { iss: team, iat: now, exp: now + MAX_SECONDS, aud: "https://appleid.apple.com", sub: client };
const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
const signature = sign("sha256", Buffer.from(input), { key: createPrivateKey(readFileSync(p8)), dsaEncoding: "ieee-p1363" });

console.log(`${input}.${b64url(signature)}`);
console.error(`\nPaste the line above into Supabase → Authentication → Providers → Apple → Secret Key.`);
console.error(`It stops working on ${new Date((now + MAX_SECONDS) * 1000).toDateString()}: make a new one before then.`);
