/**
 * Real photos of the boarding facility, supplied by the client.
 * Files live in /public/photos/location. Use these everywhere instead of stock images.
 * Import from here so alt text and dimensions stay consistent (next/image needs them).
 */
export type Photo = {
  src: string;
  alt: string;
  width: number;
  height: number;
  orientation: "landscape" | "portrait";
  /** Where this photo works best. */
  use: string;
  /** Tiny base64 preview for next/image placeholder="blur". */
  blur?: string;
};

const L = { width: 1448, height: 1086, orientation: "landscape" } as const;
const P = { width: 1086, height: 1448, orientation: "portrait" } as const;

export const photos = {
  lawnPoolAerial: {
    src: "/photos/location/location-01.jpg",
    // 20px preview shown while the full photo loads
    blur: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAASABIAAD/4QBMRXhpZgAATU0AKgAAAAgAAYdpAAQAAAABAAAAGgAAAAAAA6ABAAMAAAABAAEAAKACAAQAAAABAAAAFKADAAQAAAABAAAADwAAAAD/7QA4UGhvdG9zaG9wIDMuMAA4QklNBAQAAAAAAAA4QklNBCUAAAAAABDUHYzZjwCyBOmACZjs+EJ+/8AAEQgADwAUAwEiAAIRAQMRAf/EAB8AAAEFAQEBAQEBAAAAAAAAAAABAgMEBQYHCAkKC//EALUQAAIBAwMCBAMFBQQEAAABfQECAwAEEQUSITFBBhNRYQcicRQygZGhCCNCscEVUtHwJDNicoIJChYXGBkaJSYnKCkqNDU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6g4SFhoeIiYqSk5SVlpeYmZqio6Slpqeoqaqys7S1tre4ubrCw8TFxsfIycrS09TV1tfY2drh4uPk5ebn6Onq8fLz9PX29/j5+v/EAB8BAAMBAQEBAQEBAQEAAAAAAAABAgMEBQYHCAkKC//EALURAAIBAgQEAwQHBQQEAAECdwABAgMRBAUhMQYSQVEHYXETIjKBCBRCkaGxwQkjM1LwFWJy0QoWJDThJfEXGBkaJicoKSo1Njc4OTpDREVGR0hJSlNUVVZXWFlaY2RlZmdoaWpzdHV2d3h5eoKDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uLj5OXm5+jp6vLz9PX29/j5+v/bAEMABAQEBAQEBgQEBgkGBgYJDAkJCQkMDwwMDAwMDxIPDw8PDw8SEhISEhISEhUVFRUVFRkZGRkZHBwcHBwcHBwcHP/bAEMBBAUFBwcHDAcHDB0UEBQdHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHR0dHf/dAAQAAv/aAAwDAQACEQMRAD8A85t9FuIomsp0haORirt82XOcMXLKecdc4NaEWlpE8RhnV0dzFvRR5vB+XmQvjnBrt/7X1e2kGjNcJa31zKPLeVTOjE4+VWGNh758vHvW5deK00aCC0123W8s1mjW6m2JujY874z9/Ix06EZHU18vVpqlOMXFtPqlovXy+R7VbOcY5Nc9kttEv87feeLSab4fkYm7e5lkBIJDnHBPA2lBj8Pem/2T4W/u3X/fcn/xyvZdd0Q6PfCGO6ZI5kEyNANgdWJG5lBGG4wfoPpWN5Un/P8AXH5n/wCKq1RxCVvZv7kee8diG7uq/vf+Z//Z",
    alt: "Fenced lawn and splash pool seen from under the terracotta roof, coconut palms behind",
    ...L,
    use: "Landing hero, wide banners",
  },
  frontYardStairs: {
    src: "/photos/location/location-02.png",
    alt: "White picket fence, lawn and blue steel stairs under the terracotta roof",
    ...P,
    use: "Sign-in / sign-up side panel",
  },
  palmGroveYard: {
    src: "/photos/location/location-03.png",
    alt: "Open play yard with artificial grass among tall coconut palms",
    ...L,
    use: "Outdoor play section, daycare service",
  },
  kennelHall: {
    src: "/photos/location/location-04.png",
    alt: "Bright kennel hall with white suites, yellow paw prints and a blue roof frame",
    ...P,
    use: "Boarding service, suites section",
  },
  kennelCollage: {
    src: "/photos/location/location-05.png",
    alt: "Collage of the kennel hall and individual suites, one with a dog resting inside",
    ...L,
    use: "Boarding service details, gallery",
  },
  entranceShrine: {
    src: "/photos/location/location-06.png",
    alt: "Entrance with a small brass shrine, plants and a 'Splash. Play. Repeat.' sign",
    ...P,
    use: "About / gallery only — has a religious shrine, not for ads or hero",
  },
  playHallWide: {
    src: "/photos/location/location-07.png",
    alt: "Covered indoor play hall with blue floor, agility ramps and 'Play. Run. Wag. Repeat.' mural",
    ...L,
    use: "Daycare / play section, staff dashboard header",
  },
  palmGroveTall: {
    src: "/photos/location/location-08.png",
    alt: "Coconut palm grove play yard with stepping stones on green turf",
    ...P,
    use: "Mobile hero, tall cards",
  },
  playHallMural: {
    src: "/photos/location/location-09.png",
    alt: "Play hall mural reading 'Play. Run. Wag. Repeat.' with dog silhouettes and an agility ramp",
    ...L,
    use: "Empty states, customer dashboard header",
  },
  lawnPoolDogs: {
    src: "/photos/location/location-10.png",
    alt: "Two dogs on the lawn next to the splash pool, palms in the background",
    ...P,
    use: "Booking confirmation, customer-facing pages",
  },
  sideGarden: {
    src: "/photos/location/location-11.png",
    alt: "Narrow side garden with lawn, planter beds and picket fence under palm trees",
    ...P,
    use: "Secondary pages, settings, footer band",
  },
} satisfies Record<string, Photo>;

export const gallery: Photo[] = Object.values(photos);

/** Colours pulled from the facility itself — use these, not generic palettes. */
export const facilityPalette = {
  deepBlue: "#1F3F94", // steel frames, doors, mural silhouettes
  sunflower: "#F2C230", // paw prints, mural circles
  terracotta: "#C4502E", // roof tiles
  lawn: "#3E8E3A", // turf
  chalk: "#FAFAF7", // walls, picket fence
} as const;
