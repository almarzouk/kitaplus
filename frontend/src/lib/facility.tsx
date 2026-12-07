"use client";

import { createContext, useContext, useEffect, useState } from "react";
import { setApiFacility } from "./api";
import { useSession, type Facility } from "./session";

const Ctx = createContext<{ facility: Facility | null; facilities: Facility[]; setFacilityId: (id: number) => void }>({
  facility: null,
  facilities: [],
  setFacilityId: () => {},
});

/** Gewählte Einrichtung (nur UI-Präferenz, als Cookie gemerkt) */
export function FacilityProvider({ children }: { children: React.ReactNode }) {
  const me = useSession();
  const [id, setId] = useState<number | null>(null);
  useEffect(() => {
    const m = document.cookie.match(/(?:^|;\s*)kp_fac=(\d+)/);
    if (m) setId(Number(m[1]));
  }, []);
  const facility = me.facilities.find((f) => f.id === id) ?? me.facilities[0] ?? null;
  // Vor dem Rendern der Kinder setzen, damit die ersten Abfragen schon die richtige Einrichtung senden.
  setApiFacility(facility?.id ?? null);
  const setFacilityId = (fid: number) => {
    document.cookie = `kp_fac=${fid}; Path=/; Max-Age=31536000; SameSite=Lax`;
    setId(fid);
  };
  return <Ctx.Provider value={{ facility, facilities: me.facilities, setFacilityId }}>{children}</Ctx.Provider>;
}

export const useFacility = () => useContext(Ctx);
