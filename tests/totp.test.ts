import { describe, expect, it } from "vitest";

import { adresseTotp, codeDuPas, codeSecoursNormalise, deBase32, enBase32, nouveauSecret, nouveauxCodesSecours, pasCourant, pasDuCode } from "@/lib/auth/totp";

describe("codes à six chiffres", () => {
  // Vecteurs de la RFC 6238 (SHA-1), réduits à leurs six derniers chiffres.
  const secret = enBase32(Buffer.from("12345678901234567890"));
  it("suit la norme", () => {
    for (const [t, code] of [[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [20000000000, "353130"]] as const) {
      expect(codeDuPas(secret, pasCourant(new Date(t * 1000)))).toBe(code);
    }
  });
  it("relit ses clés", () => {
    expect(secret).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(deBase32(secret).toString()).toBe("12345678901234567890");
    expect(deBase32(nouveauSecret())).toHaveLength(20);
  });
  it("tolère un pas d'écart, et jamais deux usages du même code", () => {
    const t = new Date(1_800_000_000_000);
    const pas = pasCourant(t);
    expect(pasDuCode(secret, codeDuPas(secret, pas - 1), t, null)).toBe(pas - 1);
    expect(pasDuCode(secret, codeDuPas(secret, pas + 2), t, null)).toBeNull();
    expect(pasDuCode(secret, codeDuPas(secret, pas), t, pas)).toBeNull();
    expect(pasDuCode(secret, "12345", t, null)).toBeNull();
  });
  it("donne des codes de secours distincts, relus malgré la frappe", () => {
    const codes = nouveauxCodesSecours();
    expect(new Set(codes).size).toBe(8);
    expect(codeSecoursNormalise(` ${codes[0].toLowerCase().replace("-", " ")} `)).toBe(codes[0].replace("-", ""));
    expect(codeSecoursNormalise("123456")).toBeNull();
  });
  it("écrit une adresse que lisent les applications", () => {
    expect(adresseTotp("ABC", "a@b.ci", "Mon App")).toBe("otpauth://totp/Mon%20App%3Aa%40b.ci?secret=ABC&issuer=Mon%20App&algorithm=SHA1&digits=6&period=30");
  });
});
