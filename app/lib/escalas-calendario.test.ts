/**
 * A listagem de escalas mostrava domingo 01/03 como "Sáb, 28/02" no navegador
 * em −03 (Fase 21, #3). O teste força esse fuso.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { agruparPorDia, diaDaSemanaBR, diaMesBR } from "./escalas-calendario";

let tz: string | undefined;
beforeAll(() => {
  tz = process.env.TZ;
  process.env.TZ = "America/Sao_Paulo";
});
afterAll(() => {
  if (tz === undefined) delete process.env.TZ;
  else process.env.TZ = tz;
});

describe("escalas na tela", () => {
  const domingo = new Date("2026-03-01T00:00:00.000Z");

  it("rótulo do dia e da semana da escala de 01/03 (domingo)", () => {
    expect(diaMesBR(domingo)).toBe("01/03");
    expect(diaDaSemanaBR(domingo)).toBe("Dom");
  });

  it("agrupa pelo dia de calendário, não pelo dia local", () => {
    const grupos = agruparPorDia([
      { id: "b", data: "2026-03-08T00:00:00.000Z" },
      { id: "a", data: domingo },
      { id: "c", data: "2026-03-01T00:00:00.000Z" },
    ]);
    expect(grupos.map((g) => g.key)).toEqual(["2026-03-01", "2026-03-08"]);
    expect(grupos[0]!.items.map((i) => i.id)).toEqual(["a", "c"]);
    expect(diaDaSemanaBR(grupos[0]!.data)).toBe("Dom");
  });
});
