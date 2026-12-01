const EARTH_RADIUS_METERS = 6_371_000;
const BASE_RADIUS_METERS = 25;
const INDOOR_BUFFER_MAX_METERS = 40;
const ACCURACY_DRIFT_THRESHOLD_METERS = 15;

function toRadians(degrees: number): number {
  return (degrees * Math.PI) / 180;
}

/**
 * Calculates great-circle Haversine distance between two coordinates in meters.
 */
export function calculateHaversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLng = toRadians(lng2 - lng1);
  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);

  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLng / 2) ** 2;

  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(a));
}

/**
 * Enforces the 25-meter classroom geofence, allowing an indoor tolerance buffer
 * up to 40 meters only when browser GPS accuracy exceeds 15 meters.
 */
export function isWithinGeofence(
  teacherLat: number,
  teacherLng: number,
  studentLat: number,
  studentLng: number,
  gpsAccuracy: number
): { allowed: boolean; distanceMeters: number; maxAllowedMeters: number } {
  const distanceMeters = calculateHaversineMeters(
    teacherLat,
    teacherLng,
    studentLat,
    studentLng
  );
  const maxAllowedMeters =
    gpsAccuracy > ACCURACY_DRIFT_THRESHOLD_METERS
      ? INDOOR_BUFFER_MAX_METERS
      : BASE_RADIUS_METERS;

  return {
    allowed: distanceMeters <= maxAllowedMeters,
    distanceMeters,
    maxAllowedMeters,
  };
}
