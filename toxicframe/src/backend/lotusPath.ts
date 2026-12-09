// DE's "/Lotus/StoreItems/..." paths -> the plain "/Lotus/..." path. Only a leading match counts.
export const plainLotusPath = (p: string): string => p.replace(/^\/Lotus\/StoreItems\//, '/Lotus/')
