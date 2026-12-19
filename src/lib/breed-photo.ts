import PHOTOS from "./breed-photos.json";

const photos = PHOTOS as Record<string, string>;

// Short names people type, and the full name the photos are kept under.
const SHORT: Record<string, string> = {
  "dog:Indie": "Indie (Indian Pariah)",
  "cat:Indie": "Indie (Indian cat)",
  "dog:Labrador": "Labrador Retriever",
  "dog:Lab": "Labrador Retriever",
  "dog:Golden": "Golden Retriever",
  "dog:Doberman": "Doberman Pinscher",
  "dog:Husky": "Siberian Husky",
  "dog:Cocker Spaniel": "Cocker Spaniel (English)",
  "dog:Spitz": "Indian Spitz",
  "dog:Shih tzu": "Shih Tzu",
};
const keys = Object.keys(photos);

function lookup(kind: "dog" | "cat", breed: string) {
  const name = breed.trim();
  const full = SHORT[`${kind}:${name}`];
  if (photos[`${kind}:${name}`]) return photos[`${kind}:${name}`];
  if (full && photos[`${kind}:${full}`]) return photos[`${kind}:${full}`];
  // "German Shepherd" finds "German Shepherd Dog", and so on.
  const start = `${kind}:${name.toLowerCase()}`;
  const near = keys.find((k) => k.toLowerCase().startsWith(start));
  return near ? photos[near] : undefined;
}

/** The breed's photo, if there is one. */
export function photoFor(breed: string, species?: "dog" | "cat" | "other") {
  if (!breed.trim()) return undefined;
  if (species === "dog" || species === "cat") return lookup(species, breed);
  return lookup("dog", breed) ?? lookup("cat", breed);
}
