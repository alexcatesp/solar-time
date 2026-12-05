declare module 'tz-lookup' {
  /** Devuelve el identificador IANA de la zona horaria para unas coordenadas. */
  export default function tzlookup(lat: number, lon: number): string;
}
