import crypto from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import forge from "node-forge";
import sharp from "sharp";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/supabase/server", () => ({ createServiceClient: () => ({}) }));

const { buildCard } = await import("@/lib/wallet/card");
const { makeKeyAndCsr, certInfo, buildPass, passJson, certToPem } = await import("@/lib/wallet/apple");
const { googleObject, saveUrl } = await import("@/lib/wallet/google");
const { stripPng } = await import("@/lib/wallet/images");

const BASE = "https://cups.example";
const row = {
  id: "0b8f5c1e-3a3b-4c47-9d64-0c5b1f4f2a10",
  phone: "971501234567",
  name: "Sara",
  locale: "en",
  stamps: 21,
  birthday_gift_until: null,
  link_token: "abcdefghijklmnopqrstuvwx",
  wallet_changed_at: "2026-12-01T07:00:00.123456+00:00",
  wallet_message: null,
  wallet_message_at: null,
};
const settings = { name: "CUPS", name_ar: "كبس", stamps_per_reward: 9, wallet_message: "Double stamps today!", wallet_message_at: "2026-12-01T06:00:00Z" };

/** A certificate for the key, signed by itself (stands in for Apple's). */
function selfSigned(keyPem: string, uid: string) {
  const key = forge.pki.privateKeyFromPem(keyPem) as forge.pki.rsa.PrivateKey;
  const cert = forge.pki.createCertificate();
  cert.publicKey = forge.pki.setRsaPublicKey(key.n, key.e);
  cert.serialNumber = "01";
  cert.validity.notBefore = new Date();
  cert.validity.notAfter = new Date(Date.now() + 365 * 864e5);
  const attrs = [{ type: "0.9.2342.19200300.100.1.1", value: uid }, { name: "organizationalUnitName", value: "ULZ562PCJB" }, { name: "commonName", value: "Pass Type ID" }];
  cert.setSubject(attrs);
  cert.setIssuer(attrs);
  cert.sign(key, forge.md.sha256.create());
  return forge.pki.certificateToPem(cert);
}

describe("wallet card content", () => {
  it("counts stamps on the card and free drinks, and shows the newest message", () => {
    const c = buildCard(row, settings, BASE);
    expect(c.cardStamps).toBe(3);
    expect(c.freeDrinks).toBe(2);
    expect(c.message).toBe("Double stamps today!");
    expect(c.link).toBe(`${BASE}/my/${row.link_token}`);
    const mine = buildCard({ ...row, wallet_message: "Hi Sara", wallet_message_at: "2026-12-01T07:00:00Z" }, settings, BASE);
    expect(mine.message).toBe("Hi Sara");
  });
  it("adds the birthday gift while it is valid", () => {
    const c = buildCard({ ...row, stamps: 0, birthday_gift_until: "2999-01-01" }, settings, BASE);
    expect(c.freeDrinks).toBe(1);
    expect(c.giftUntil).toBe("2999-01-01");
  });
  it("Arabic card uses the Arabic cafe name", () => {
    expect(buildCard({ ...row, locale: "ar" }, settings, BASE).cafe).toBe("كبس");
  });
});

describe("Apple Wallet", () => {
  const { keyPem, csrPem } = makeKeyAndCsr("pass.com.cups.stamps key");
  const certPem = selfSigned(keyPem, "pass.com.cups.stamps");

  it("makes a request file Apple can read, and checks the certificate against the key", () => {
    expect(csrPem).toContain("BEGIN CERTIFICATE REQUEST");
    expect(forge.pki.certificationRequestFromPem(csrPem).verify()).toBe(true);
    const info = certInfo(certPem, keyPem);
    expect(info).toMatchObject({ passTypeId: "pass.com.cups.stamps", teamId: "ULZ562PCJB", matchesKey: true });
    expect(certInfo(certPem, makeKeyAndCsr("other").keyPem).matchesKey).toBe(false);
  });

  it("reads Apple's .cer (DER) as well as PEM", () => {
    const der = Buffer.from(forge.asn1.toDer(forge.pki.certificateToAsn1(forge.pki.certificateFromPem(certPem))).getBytes(), "binary");
    expect(certToPem(der)).toBe(certToPem(Buffer.from(certPem)));
  });

  it("pass.json: serial, auth token, web service and notifications", () => {
    const card = buildCard(row, settings, BASE);
    const j = passJson(card, { apple_team_id: "ULZ562PCJB", apple_pass_type_id: "pass.com.cups.stamps" } as never, `${BASE}/api/wallet/apple`);
    expect(j).toMatchObject({ serialNumber: row.id, authenticationToken: row.link_token, teamIdentifier: "ULZ562PCJB", webServiceURL: `${BASE}/api/wallet/apple` });
    const fields = [...j.storeCard.headerFields, ...j.storeCard.secondaryFields, ...j.storeCard.auxiliaryFields, ...j.storeCard.backFields] as { key: string; value: unknown; changeMessage?: string }[];
    expect(fields.find((f) => f.key === "stamps")).toMatchObject({ value: "3 / 9", changeMessage: expect.stringContaining("%@") });
    expect(fields.find((f) => f.key === "news")).toMatchObject({ value: "Double stamps today!", changeMessage: "%@" });
    expect(j.barcodes[0]).toMatchObject({ format: "PKBarcodeFormatQR", message: card.link, altText: "•••567" });
  });

  it("builds a signed .pkpass", async () => {
    const card = buildCard(row, settings, BASE);
    const cfg = {
      apple_team_id: "ULZ562PCJB",
      apple_pass_type_id: "pass.com.cups.stamps",
      apple_key_pem: keyPem,
      apple_cert_pem: certPem,
      apple_wwdr_pem: certPem,
    } as never;
    const file = await buildPass(card, cfg, `${BASE}/api/wallet/apple`);
    expect(file.subarray(0, 2).toString()).toBe("PK"); // a zip
    const names = file.toString("latin1");
    for (const n of ["pass.json", "manifest.json", "signature", "icon.png", "strip@2x.png", "logo.png"]) expect(names).toContain(n);
  }, 30_000);
});

describe("Google Wallet", () => {
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const cfg = {
    google_issuer_id: "3388000000012345678",
    google_service_account: { client_email: "wallet@cups.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }).toString() },
  } as never;

  it("one card per customer, with stamps, free drinks and the cups picture", () => {
    const o = googleObject(buildCard(row, settings, BASE), cfg, BASE);
    expect(o.id).toBe(`3388000000012345678.${row.id}`);
    expect(o.loyaltyPoints.balance.string).toBe("3 / 9");
    expect(o.secondaryLoyaltyPoints.balance.int).toBe(2);
    expect(o.heroImage.sourceUri.uri).toBe(`${BASE}/api/wallet/strip/3/9`);
  });

  it("the save link is a JWT signed by the service account", () => {
    const url = saveUrl(buildCard(row, settings, BASE), cfg, BASE);
    const jwt = url.replace("https://pay.google.com/gp/v/save/", "");
    const [h, b, sig] = jwt.split(".");
    expect(crypto.createVerify("RSA-SHA256").update(`${h}.${b}`).verify(publicKey, Buffer.from(sig, "base64url"))).toBe(true);
    const body = JSON.parse(Buffer.from(b, "base64url").toString());
    expect(body).toMatchObject({ aud: "google", typ: "savetowallet", origins: [BASE] });
    expect(body.payload.loyaltyObjects[0].classId).toBe("3388000000012345678.cups_stamp_card");
  });
});

describe("stamp strip picture", () => {
  it("Apple size at 2x, and Google's hero size", async () => {
    expect(await sharp(await stripPng(3, 9, 2)).metadata()).toMatchObject({ width: 750, height: 246, format: "png" });
    expect(await sharp(await stripPng(12, 12, 1, 1032, 336)).metadata()).toMatchObject({ width: 1032, height: 336 });
  });
});
