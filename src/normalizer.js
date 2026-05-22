function normalizeDahuaEvent(rawEvent, cameraIp) {
  console.log('[NORMALIZER] Normalizando evento Dahua...');
  
  try {
    const normalized = {
      plate: extractPlate(rawEvent),
      country: extractCountry(rawEvent),
      confidence: extractConfidence(rawEvent),
      timestamp: extractTimestamp(rawEvent),
      utc: rawEvent.UTC,
      cameraIp: cameraIp,
      cameraName: extractCameraName(rawEvent),
      direction: extractDirection(rawEvent),
      vehicleColor: extractVehicleColor(rawEvent),
      vehicleType: extractVehicleType(rawEvent),
      rawEvent: rawEvent
    };

    console.log('[NORMALIZER] ✓ Evento normalizado:', JSON.stringify(normalized, null, 2));
    return normalized;
  } catch (error) {
    console.error('[NORMALIZER] ✗ Error al normalizar evento:', error.message);
    throw error;
  }
}

function extractPlate(event) {
  if (event.PlateNumber) return event.PlateNumber;
  if (event.plate) return event.plate;
  if (event.LicensePlate) return event.LicensePlate;
  if (event.data && event.data.PlateNumber) return event.data.PlateNumber;
  return 'UNKNOWN';
}

function extractCountry(event) {
  if (event.Country) return event.Country;
  if (event.country) return event.country;
  if (event.data && event.data.Country) return event.data.Country;
  return null;
}

function extractConfidence(event) {
  if (event.Confidence !== undefined) return parseFloat(event.Confidence);
  if (event.confidence !== undefined) return parseFloat(event.confidence);
  if (event.PlateConfidence !== undefined) return parseFloat(event.PlateConfidence);
  if (event.data && event.data.Confidence !== undefined) return parseFloat(event.data.Confidence);
  return null;
}

function extractTimestamp(event) {
  if (event.UTC) return new Date(event.UTC * 1000);
  if (event.LocaleTime) return new Date(event.LocaleTime);
  if (event.timestamp) return new Date(event.timestamp);
  if (event.EventTime) return new Date(event.EventTime);
  if (event.data && event.data.UTC) return new Date(event.data.UTC * 1000);
  return new Date();
}

function extractCameraName(event) {
  if (event.DeviceName) return event.DeviceName;
  if (event.deviceName) return event.deviceName;
  if (event.MachineName) return event.MachineName;
  if (event.Name) return event.Name;
  if (event.data && event.data.DeviceName) return event.data.DeviceName;
  return null;
}

function extractDirection(event) {
  if (event.Direction) return event.Direction;
  if (event.direction) return event.direction;
  if (event.LaneDirection) return event.LaneDirection;
  if (event.data && event.data.Direction) return event.data.Direction;
  return null;
}

function extractVehicleColor(event) {
  if (event.VehicleColor) return event.VehicleColor;
  if (event.vehicleColor) return event.vehicleColor;
  if (event.Color) return event.Color;
  if (event.data && event.data.VehicleColor) return event.data.VehicleColor;
  return null;
}

function extractVehicleType(event) {
  if (event.VehicleSize) return event.VehicleSize;
  if (event.VehicleType) return event.VehicleType;
  if (event.vehicleType) return event.vehicleType;
  if (event.Type) return event.Type;
  if (event.data && event.data.VehicleType) return event.data.VehicleType;
  return null;
}

module.exports = {
  normalizeDahuaEvent
};
