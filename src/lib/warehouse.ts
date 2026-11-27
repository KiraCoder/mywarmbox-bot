/** The two stock locations. Pure helpers (no database) so they are easy to test. */
export type Warehouse = "bishkek" | "osh";
export const WAREHOUSES: Warehouse[] = ["bishkek", "osh"];
export const WAREHOUSE_LABEL: Record<Warehouse, string> = { bishkek: "Бишкек", osh: "Ош" };

/** Where orders to other regions ship from. "nearest" = southern regions from Osh, the rest from Bishkek. */
export type RegionWarehouse = Warehouse | "nearest";

// Places in the south (Osh, Jalal-Abad and Batken oblasts) that are closer to the Osh warehouse.
const SOUTH = [
  "ош", "osh", "кара-суу", "карасуу", "узген", "өзгөн", "озгон", "ноокат", "араван", "кара-кульджа", "алай", "гульча", "гулчо",
  "чон-алай", "дароот-коргон", "джалал-абад", "жалал-абад", "жалалабад", "jalal-abad", "базар-коргон", "сузак", "ноокен",
  "масы", "кочкор-ата", "майлуу-суу", "майлуу суу", "таш-кумыр", "кара-куль", "кара-көл", "аксы", "кербен", "ала-бука", "чаткал",
  "токтогул", "баткен", "batken", "кызыл-кия", "кызылкия", "сулюкта", "сүлүктү", "кадамжай", "исфана", "лейлек", "айдаркен",
];

export function isSouth(city: string): boolean {
  const c = city.toLowerCase().replace(/ё/g, "е");
  return SOUTH.some((s) => c.includes(s));
}

/** Default warehouse for an order going to this city. */
export function warehouseFor(region: "bishkek" | "osh" | "region" | "pickup", city: string, regionWarehouse: RegionWarehouse): Warehouse {
  if (region === "bishkek") return "bishkek";
  if (region === "osh") return "osh";
  if (region === "pickup") return "bishkek";
  if (regionWarehouse === "nearest") return isSouth(city) ? "osh" : "bishkek";
  return regionWarehouse;
}
