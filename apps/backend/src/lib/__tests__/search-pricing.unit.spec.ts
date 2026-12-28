import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

import { loadStoreProfile } from "../store-profile";
import { PRICE_CURRENCIES, priceCurrencies, priceFields } from "../../search/helpers/pricing";

const profile = loadStoreProfile(process.env.STORE_PROFILE_PATH);

describe("moedas do índice de busca", () => {
  it("inclui a moeda do perfil da loja", () => {
    expect(PRICE_CURRENCIES).toContain(profile.currency);
    expect(priceFields).toHaveProperty(`min_price_${profile.currency}`);
  });

  it("acompanha outro perfil, sem moeda fixa no código", () => {
    const dir = mkdtempSync(join(tmpdir(), "profile-"));
    const file = join(dir, "profile.json");
    const source = JSON.parse(
      readFileSync(process.env.STORE_PROFILE_PATH!, "utf-8"),
    );
    writeFileSync(file, JSON.stringify({ ...source, currency: "clp" }));

    try {
      expect(priceCurrencies(file)).toEqual(["clp"]);
    } finally {
      rmSync(dir, { recursive: true });
    }
  });
});
