import { describe, expect, it } from "vitest";

import { GUIDES_INSTALLATION, plateformeInstallation, valeurBadge } from "@/lib/installation";

const UA = {
  iphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1",
  chromeIphone: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0.6778.73 Mobile/15E148 Safari/604.1",
  ipad: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  android: "Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36",
  windowsEdge: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0",
  linuxChrome: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  macChrome: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  macSafari: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15",
  firefox: "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0",
};

describe("plateformeInstallation", () => {
  it("reconnaît iPhone et iPad, quel que soit le navigateur", () => {
    expect(plateformeInstallation({ userAgent: UA.iphone })).toBe("iphone");
    expect(plateformeInstallation({ userAgent: UA.chromeIphone })).toBe("iphone");
    // Un iPad récent se présente comme un Mac, mais il est tactile.
    expect(plateformeInstallation({ userAgent: UA.ipad, pointsTactiles: 5 })).toBe("iphone");
  });

  it("reconnaît Android", () => {
    expect(plateformeInstallation({ userAgent: UA.android })).toBe("android");
  });

  it("reconnaît les navigateurs Chromium sur Windows, Linux et Mac", () => {
    expect(plateformeInstallation({ userAgent: UA.windowsEdge })).toBe("ordinateur-chromium");
    expect(plateformeInstallation({ userAgent: UA.linuxChrome })).toBe("ordinateur-chromium");
    expect(plateformeInstallation({ userAgent: UA.macChrome })).toBe("ordinateur-chromium");
  });

  it("distingue Safari Mac et Firefox ordinateur", () => {
    expect(plateformeInstallation({ userAgent: UA.macSafari, pointsTactiles: 0 })).toBe("mac-safari");
    expect(plateformeInstallation({ userAgent: UA.firefox })).toBe("firefox");
    expect(plateformeInstallation({ userAgent: "curl/8.0" })).toBe("inconnue");
  });

  it("a un guide non vide pour chaque plateforme", () => {
    for (const guide of Object.values(GUIDES_INSTALLATION)) {
      expect(guide.titre).not.toBe("");
      expect(guide.etapes.length).toBeGreaterThan(0);
    }
  });
});

describe("valeurBadge", () => {
  it("additionne notifications et messages, borné à 99", () => {
    expect(valeurBadge(3, 2)).toBe(5);
    expect(valeurBadge(0, null)).toBe(0);
    expect(valeurBadge(80, 40)).toBe(99);
  });
});
