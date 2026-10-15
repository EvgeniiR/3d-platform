import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { Reader } from 'mmdb-lib';

/** The coarsest place the visitor estimate keeps: an ISO 3166-1 country and its first subdivision. */
export interface VisitorLocation {
  readonly country: string;
  /** The source database's English subdivision name; the dashboard chooses the label. */
  readonly region: string | null;
}

/** Resolves a request address in memory. The address is never stored or sent anywhere. */
export type Locator = (address: string) => VisitorLocation | null;

export const noLocation: Locator = () => null;

const REGION_MAX_LENGTH = 100;

interface NamedPlace {
  readonly names?: { readonly en?: unknown };
}
interface CityRecord {
  readonly country?: { readonly iso_code?: unknown };
  readonly subdivisions?: readonly NamedPlace[];
}

/** Keeps only the country code and the first subdivision name from a GeoIP2-shaped record. */
export function locationFromRecord(record: unknown): VisitorLocation | null {
  if (record === null || typeof record !== 'object') return null;
  const city = record as CityRecord;
  const country = city.country?.iso_code;
  if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country)) return null;
  const name = Array.isArray(city.subdivisions) ? city.subdivisions[0]?.names?.en : undefined;
  const region = typeof name === 'string' ? name.trim() : '';
  return { country, region: region.length > 0 && region.length <= REGION_MAX_LENGTH ? region : null };
}

export interface AddressDatabase {
  get(address: string): unknown;
}

export function createLocator(database: AddressDatabase): Locator {
  return (address) => {
    // The reader accepts shortened forms such as `1.2.3` and would place them somewhere.
    if (isIP(address) === 0) return null;
    try {
      return locationFromRecord(database.get(address));
    } catch {
      return null;
    }
  };
}

/**
 * Loads a DB-IP or MaxMind city database in MMDB format. The lookup is local by design:
 * a geolocation web service would send every teacher's address to a third party (D-095).
 */
export function openLocator(path: string): Locator {
  return createLocator(new Reader(readFileSync(path)));
}
