import "server-only";
import http2 from "node:http2";
import forge from "node-forge";
import { PKPass } from "passkit-generator";
import { cardText, type WalletCard } from "./card";
import { CARD, iconPng, stripPng } from "./images";
import type { WalletConfig } from "./config";

/* ---------------------------------------------------------------------------
 * Setup: the key and the request file (CSR) Apple asks for, made here so the
 * owner never needs a Mac or a command line. The key stays in the database.
 * ------------------------------------------------------------------------- */

export function makeKeyAndCsr(commonName: string) {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const csr = forge.pki.createCertificationRequest();
  csr.publicKey = keys.publicKey;
  csr.setSubject([
    { name: "commonName", value: commonName },
    { name: "countryName", value: "AE" },
  ]);
  csr.sign(keys.privateKey, forge.md.sha256.create());
  return { keyPem: forge.pki.privateKeyToPem(keys.privateKey), csrPem: forge.pki.certificationRequestToPem(csr) };
}

/** A certificate file (.cer from Apple is DER; .pem also accepted) as PEM. */
export function certToPem(file: Buffer) {
  const text = file.toString("utf8");
  if (text.includes("-----BEGIN CERTIFICATE-----")) return forge.pki.certificateToPem(forge.pki.certificateFromPem(text));
  const asn1 = forge.asn1.fromDer(forge.util.createBuffer(file.toString("binary")));
  return forge.pki.certificateToPem(forge.pki.certificateFromAsn1(asn1));
}

/** What the certificate says: is it a Pass Type ID certificate, for which pass type, matching our key, valid until when. */
export function certInfo(certPem: string, keyPem: string | null) {
  const cert = forge.pki.certificateFromPem(certPem);
  const uid = cert.subject.getField({ type: "0.9.2342.19200300.100.1.1" })?.value as string | undefined; // UID = pass type id
  const team = cert.subject.getField("OU")?.value as string | undefined;
  let matchesKey = false;
  if (keyPem) {
    const key = forge.pki.privateKeyFromPem(keyPem) as forge.pki.rsa.PrivateKey;
    const pub = cert.publicKey as forge.pki.rsa.PublicKey;
    matchesKey = pub.n.equals(key.n) && pub.e.equals(key.e);
  }
  return { passTypeId: uid ?? null, teamId: team ?? null, matchesKey, validUntil: cert.validity.notAfter.toISOString() };
}

/** Apple's intermediate certificate (WWDR G4), needed to sign every card. Public, fetched once at setup. */
export async function fetchWwdr() {
  const res = await fetch("https://www.apple.com/certificateauthority/AppleWWDRCAG4.cer", { signal: AbortSignal.timeout(15_000) });
  if (!res.ok) throw new Error(`Apple WWDR ${res.status}`);
  return certToPem(Buffer.from(await res.arrayBuffer()));
}

/* ---------------------------------------------------------------------------
 * The card (.pkpass)
 * ------------------------------------------------------------------------- */

const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255})`;
};

let images: Record<string, Buffer> | null = null;
async function staticImages() {
  if (images) return images;
  const [i1, i2, i3, l1, l2, l3] = await Promise.all([iconPng(29), iconPng(58), iconPng(87), iconPng(50), iconPng(100), iconPng(150)]);
  images = { "icon.png": i1, "icon@2x.png": i2, "icon@3x.png": i3, "logo.png": l1, "logo@2x.png": l2, "logo@3x.png": l3 };
  return images;
}

export function passJson(card: WalletCard, cfg: WalletConfig, webServiceURL: string) {
  const tx = cardText(card.locale);
  const memberNo = `•••${card.phoneEnd}`;
  // Layout (top to bottom): logo + "COFFEE 2 / 6", the steel strip of cups, name + free drinks,
  // the message, and the QR code with the customer number under it.
  const header: Record<string, unknown>[] = [
    { key: "stamps", label: tx.coffee, value: `${card.cardStamps} / ${card.perReward}`, changeMessage: tx.stampsChanged },
  ];
  const secondary: Record<string, unknown>[] = [
    { key: "member", label: tx.member, value: card.name || memberNo },
    { key: "free", label: tx.free, value: card.freeDrinks, changeMessage: tx.freeChanged, textAlignment: "PKTextAlignmentRight" },
  ];
  const auxiliary: Record<string, unknown>[] = [
    // On the front and always there, so a new message changes its value and iOS shows it on the
    // lock screen (changes to fields on the back of the card are not announced).
    { key: "news", label: tx.news, value: card.message || tx.noNews, changeMessage: "%@" },
  ];
  if (card.giftUntil) auxiliary.push({ key: "gift", label: tx.gift, value: tx.giftValue(card.giftUntil), changeMessage: tx.giftChanged });
  return {
    formatVersion: 1,
    passTypeIdentifier: cfg.apple_pass_type_id,
    teamIdentifier: cfg.apple_team_id,
    serialNumber: card.id,
    authenticationToken: card.token,
    webServiceURL,
    organizationName: card.cafe,
    description: `${card.cafe} ${tx.description}`,
    // No logoText: the logo already says the name, in Arabic.
    foregroundColor: rgb(CARD.fg),
    backgroundColor: rgb(CARD.bg),
    labelColor: rgb(CARD.label),
    sharingProhibited: true,
    barcodes: [{ format: "PKBarcodeFormatQR", message: card.link, messageEncoding: "iso-8859-1", altText: memberNo }],
    storeCard: {
      headerFields: header,
      secondaryFields: secondary,
      auxiliaryFields: auxiliary,
      backFields: [
        { key: "newsBack", label: tx.news, value: card.message || tx.noNews },
        { key: "link", label: tx.link, value: card.link, attributedValue: `<a href="${card.link}">${tx.link}</a>` },
        { key: "how", label: tx.how, value: tx.howText(card.perReward) },
      ],
    },
  };
}

export async function buildPass(card: WalletCard, cfg: WalletConfig, webServiceURL: string) {
  const [img, s1, s2, s3] = await Promise.all([
    staticImages(),
    stripPng(card.cardStamps, card.perReward, 1),
    stripPng(card.cardStamps, card.perReward, 2),
    stripPng(card.cardStamps, card.perReward, 3),
  ]);
  const pass = new PKPass(
    {
      ...img,
      "strip.png": s1,
      "strip@2x.png": s2,
      "strip@3x.png": s3,
      "pass.json": Buffer.from(JSON.stringify(passJson(card, cfg, webServiceURL))),
    },
    { wwdr: cfg.apple_wwdr_pem!, signerCert: cfg.apple_cert_pem!, signerKey: cfg.apple_key_pem! },
  );
  return pass.getAsBuffer();
}

/* ---------------------------------------------------------------------------
 * Updates: tell each iPhone holding the card to fetch the new one (Apple push).
 * Returns the push tokens Apple says are gone, so they can be removed.
 * ------------------------------------------------------------------------- */

export async function pushApple(tokens: string[], cfg: WalletConfig): Promise<{ sent: number; gone: string[]; failed: number }> {
  const out = { sent: 0, gone: [] as string[], failed: 0 };
  if (!tokens.length) return out;
  const client = http2.connect("https://api.push.apple.com", { cert: cfg.apple_cert_pem!, key: cfg.apple_key_pem! });
  client.on("error", () => undefined);
  try {
    await Promise.all(
      tokens.map(
        (token) =>
          new Promise<void>((resolve) => {
            const req = client.request({
              ":method": "POST",
              ":path": `/3/device/${token}`,
              "apns-topic": cfg.apple_pass_type_id!,
              "content-type": "application/json",
            });
            const timer = setTimeout(() => {
              out.failed++;
              req.close();
              resolve();
            }, 10_000);
            req.on("response", (h) => {
              const status = Number(h[":status"]);
              if (status === 200) out.sent++;
              else if (status === 410) out.gone.push(token);
              else out.failed++;
            });
            req.on("error", () => {
              out.failed++;
            });
            req.on("close", () => {
              clearTimeout(timer);
              resolve();
            });
            req.resume();
            req.end("{}");
          }),
      ),
    );
  } finally {
    client.close();
  }
  return out;
}
