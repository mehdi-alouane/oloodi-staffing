/** Opens the device's maps app with directions to the shift. */
export const directionsUrl = (location: string) =>
  `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(location)}`;
